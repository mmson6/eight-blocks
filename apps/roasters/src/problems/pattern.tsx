import { type AnswerOf, getQuality } from "@eightblocks/contracts";
import { useAsk } from "@eightblocks/phone/api/query";
import { Box } from "@eightblocks/phone/kit/box";
import { Button } from "@eightblocks/phone/kit/button";
import { Loaded } from "@eightblocks/phone/kit/loaded";
import { Card, Row, Rows } from "@eightblocks/phone/kit/rows";
import { T } from "@eightblocks/phone/kit/text";
import { useLook } from "@eightblocks/phone/look/look";
import * as w from "@eightblocks/words";
import { View } from "react-native";
import { Pane } from "../kit/pane";
import { Num, Tile } from "../kit/parts";
import { useScale, useShape } from "../kit/shape";
import { toOurs } from "../links";
import { paths } from "../paths";
import { useShop } from "../shop/shop";

type Quality = AnswerOf<typeof getQuality>;

/** "1.4 problems in 100 orders". With few orders it says how many, because a share would say nothing. */
export function rateOf(q: Pick<Quality, "months">): { readonly n: string; readonly of: string } {
  const problems = q.months.reduce((n, m) => n + m.problems, 0);
  const orders = q.months.reduce((n, m) => n + m.orders, 0);
  return orders < w.ENOUGH_FOR_A_SHARE
    ? { n: String(problems), of: `${problems === 1 ? "problem" : "problems"} in ${w.count(orders, "order")}` }
    : { n: ((problems / orders) * 100).toFixed(1), of: "problems in 100 orders" };
}

const useQuality = () => {
  const { shop } = useShop();
  return useAsk(getQuality, { params: { shop } }, { keep: true, fresh: 60 });
};

/** Kinds, how often, and what people taste (7.6). */
export function PatternOnPhone() {
  const of = useQuality();
  return (
    <Pane title="Six months" home={paths.problems} gap={14} onRefresh={() => of.refetch()}>
      <Loaded of={of} needs="The pattern">
        {(q) => <Shown quality={q} />}
      </Loaded>
    </Pane>
  );
}
export function Pattern() {
  const of = useQuality();
  return (
    <Pane
      gap={16}
      wide
      head={
        <T k="body" tone="soft">
          Six months
        </T>
      }
    >
      <Loaded of={of} needs="The pattern">
        {(q) => <Shown quality={q} />}
      </Loaded>
    </Pane>
  );
}

function Shown({ quality: q }: { readonly quality: Quality }) {
  const shape = useShape();
  const isPhone = shape === "phone";
  const scale = useScale();
  const all = q.kinds.reduce((n, k) => n + k.count, 0);
  const rate = rateOf(q);
  return (
    <>
      <Box row at="end" gap={12} wrap>
        <Num size={isPhone ? 62 : 150 * scale}>{rate.n}</Num>
        <T k={isPhone ? "body" : "h2"} style={{ paddingBottom: isPhone ? 9 : 22 * scale }}>
          {rate.of}
        </T>
      </Box>
      {all === 0 ? (
        <T tone="soft">Nobody wrote to you about a problem. That is the best this page can say.</T>
      ) : shape === "wide" ? (
        <Box row at="stretch" gap={12}>
          <Box flex>
            <Kinds quality={q} />
          </Box>
          <Box flex>
            <TryThis quality={q} />
          </Box>
        </Box>
      ) : (
        <>
          <Kinds quality={q} />
          <TryThis quality={q} />
        </>
      )}
      <Tastes quality={q} />
    </>
  );
}

function Kinds({ quality: q }: { readonly quality: Quality }) {
  const { c } = useLook();
  const most = Math.max(1, ...q.kinds.map((k) => k.count));
  return (
    <Rows inset={16}>
      {q.kinds.map((k, i) => (
        <Box key={k.kind} row gap={12} px={16} py={12} style={{ minHeight: 52 }}>
          <T k="row" style={{ flex: 1.1 }}>
            {w.problemKind(k.kind)}
          </T>
          <View aria-hidden style={{ flex: 1, height: 9, borderRadius: 5, backgroundColor: c.fill }}>
            <View
              style={{
                width: `${(100 * k.count) / most}%`,
                height: 9,
                borderRadius: 5,
                backgroundColor: i === 0 ? c.blue : c.faint,
              }}
            />
          </View>
          <Box w={26} at="end">
            <Num size={22}>{String(k.count)}</Num>
          </Box>
        </Box>
      ))}
    </Rows>
  );
}

/** What helps against the kind that comes back most often. One of a kind is no pattern. */
function TryThis({ quality: q }: { readonly quality: Quality }) {
  const { shop } = useShop();
  const { c } = useLook();
  const [top] = q.kinds;
  const advice = top && top.count > 1 ? w.PROBLEM_ADVICE[top.kind] : undefined;
  if (!advice)
    return (
      <Card>
        <Box gap={4}>
          <T k="h2">No kind of problem stands out.</T>
          <T tone="soft">Small numbers jump, so open the cases before you worry.</T>
        </Box>
      </Card>
    );
  return (
    <Card>
      <Box gap={12}>
        <Box gap={3}>
          <T k="small" w={600} color={c.link}>
            Try this
          </T>
          <T k="h2">{advice.text}</T>
        </Box>
        <Button to={toOurs(`/roaster/${shop}/${advice.to}`, shop)}>{advice.button}</Button>
      </Box>
    </Card>
  );
}

/** Totals only: nobody reads here who said it, and few answers carry no number. */
function Tastes({ quality: q }: { readonly quality: Quality }) {
  const answers = q.tastes.reduce((n, t) => n + t.answers, 0);
  const enough = q.tastes.filter((t) => t.again !== null);
  if (enough.length === 0)
    return (
      <Rows inset={62}>
        <Row
          title="What people taste"
          sub={
            answers === 0
              ? "We ask a week after somebody’s first bag of a coffee. Nobody has answered yet."
              : `${w.sentence(w.count(answers, "answer"))} so far. Numbers stand here when a coffee has five.`
          }
          picture={<Tile icon="talk" />}
        />
      </Rows>
    );
  return (
    <Rows
      title="What people taste"
      note={`From ${w.count(answers, "answer")} to “Would you buy it again?” Never who said it.`}
    >
      {enough.map((t) => (
        <Row
          key={t.coffee}
          title={w.shortCoffee(t.coffee)}
          sub={offOf(t)}
          end={`${t.again} of ${t.answers} again`}
        />
      ))}
    </Rows>
  );
}
const WHY = ["too_sour", "too_bitter", "too_light", "too_dark", "tasted_old"] as const;
const offOf = (t: Quality["tastes"][number]): string =>
  w.sentence(
    WHY.filter((k) => (t.why?.[k] ?? 0) > 0)
      .map((k) => `${t.why?.[k]} ${w.OFF_WORDS[k].toLowerCase()}`)
      .join(", "),
  ) || "Nothing was off";
