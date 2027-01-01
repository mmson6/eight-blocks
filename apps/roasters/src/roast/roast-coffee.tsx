import type { CoffeeAtWork, RoastPlan } from "@eightblocks/contracts";
import { Box } from "@eightblocks/phone/kit/box";
import { Button } from "@eightblocks/phone/kit/button";
import { Wrong } from "@eightblocks/phone/kit/field";
import { Icon } from "@eightblocks/phone/kit/icon";
import { Loaded } from "@eightblocks/phone/kit/loaded";
import { Press } from "@eightblocks/phone/kit/press";
import { Card, Row, Rows } from "@eightblocks/phone/kit/rows";
import { T } from "@eightblocks/phone/kit/text";
import { useLook } from "@eightblocks/phone/look/look";
import { byOs } from "@eightblocks/phone/look/os";
import * as w from "@eightblocks/words";
import { View } from "react-native";
import { nextWeight } from "../counter/dark";
import { useStaysOn } from "../counter/stays-on";
import { Pane } from "../kit/pane";
import { Dot, Hint, Num, PartsBar, Swatch, Tick, Tile } from "../kit/parts";
import { useShape } from "../kit/shape";
import { paths } from "../paths";
import { useTap } from "../taps/use-tap";
import { useRoast, useUnit } from "./day";
import {
  type BatchesNow,
  batchesNow,
  inPounds,
  lbOf,
  lossSays,
  phaseOf,
  toWeigh,
  usualSays,
  weighed,
} from "./plan";
import { batchWord } from "./weigh";

/** Who gets it, and every batch of it (4.2). */
export function RoastCoffeePage({
  on = "next",
  coffee: id = "",
}: {
  readonly on?: string;
  readonly coffee?: string;
}) {
  const { of, plan } = useRoast(on);
  const found = plan?.coffees.find((c) => c.id === id);
  if (!plan || !found)
    return (
      <Pane title="One coffee" home={paths.roast}>
        <Loaded of={of} needs="The roast plan">
          {() => <T tone="soft">This coffee is not in the roast anymore.</T>}
        </Loaded>
      </Pane>
    );
  return <OneCoffee plan={plan} coffee={found} />;
}

const COLORS = ["#2F6FB5", "#C8643C", "#B8860B", "#7B8794", "#8A9A5B"] as const;
interface Gets {
  readonly key: string;
  readonly name: string;
  readonly sub: string;
  readonly grams: number;
  readonly color: string;
}
/** In the colors of the numbers: ours is blue, everything else is theirs (docs/DESIGN.md). */
function whoGets(plan: RoastPlan, c: CoffeeAtWork): readonly Gets[] {
  const cafes = plan.businesses.filter((b) => b.lines.some((l) => l.name === c.name)).map((b) => b.company);
  const [ours, website, business, others, shelf] = COLORS;
  const bagsOf = (grams: number) => w.count(Math.max(1, Math.round(grams / Math.max(1, c.stepGrams))), "bag");
  const all: readonly Gets[] = [
    { key: "here", name: "Eight Blocks", sub: w.count(c.bags, "bag"), grams: c.hereGrams, color: ours },
    {
      key: "website",
      name: "Your website",
      sub: bagsOf(c.extra.website),
      grams: c.extra.website,
      color: website,
    },
    {
      key: "business",
      name: cafes.length > 0 ? w.list(cafes.slice(0, 2)) : "Cafés",
      sub: cafes.length > 2 ? `and ${cafes.length - 2} more` : "They order here",
      grams: c.businessGrams,
      color: business,
    },
    {
      key: "wholesale",
      name: "Your other cafés",
      sub: "Typed by you",
      grams: c.extra.wholesale,
      color: others,
    },
    { key: "shelf", name: "Your shelf", sub: bagsOf(c.extra.shelf), grams: c.extra.shelf, color: shelf },
  ];
  return all.filter((x) => x.grams > 0);
}

function OneCoffee({ plan, coffee: c }: { readonly plan: RoastPlan; readonly coffee: CoffeeAtWork }) {
  const shape = useShape();
  const [unit] = useUnit();
  useStaysOn(nextWeight(plan, unit));
  const now = batchesNow(c);
  const isNow = phaseOf(plan) === "now";
  const gets = whoGets(plan, c);
  const [inside] = now.inRoaster;
  const [next] = now.waits;
  const isPhone = shape === "phone";
  return (
    <Pane
      home={paths.roast}
      gap={14}
      wide
      long
      head={
        <Box row gap={14}>
          <Swatch color={c.look.color} w={12} h={isPhone ? 34 : 46} />
          <T k="h1" flex style={isPhone ? {} : { fontSize: 42, lineHeight: 48, letterSpacing: -1.2 }}>
            {c.name}
          </T>
        </Box>
      }
      right={
        plan.state.is === "roasted" || c.isBlend ? undefined : (
          <Button kind="soft" small narrow to={paths.amounts(plan.on, c.id)}>
            Change
          </Button>
        )
      }
      footer={
        isNow ? (
          <>
            {inside ? (
              <Button large icon="scale" to={paths.weigh(plan.on, c.id, inside.number)}>
                {now.of > 1 ? `What came out of batch ${inside.number}?` : "What came out?"}
              </Button>
            ) : next ? (
              <Button large icon="scale" to={paths.weigh(plan.on, c.id, next)}>
                {now.of > 1 ? `Weigh batch ${next}` : "Weigh the green coffee"}
              </Button>
            ) : c.roasted ? null : (
              <Button large to={paths.allRoasted(plan.on)}>
                It is roasted
              </Button>
            )}
            {c.roasted || c.isBlend ? null : (
              <Button kind="soft" large to={paths.cannotRoast(plan.on, c.id)}>
                We cannot roast it
              </Button>
            )}
          </>
        ) : undefined
      }
    >
      <Card gap={12}>
        <Box row wrap spread="between" gap={10} style={{ rowGap: 0 }}>
          <T w={600}>Who gets it</T>
          <T w={500} style={{ fontSize: 21, lineHeight: 27 }}>{`${inPounds(c.grams)} roasted`}</T>
        </Box>
        <PartsBar parts={gets.map((g) => ({ key: g.key, part: g.grams, color: g.color }))} />
        {isPhone ? (
          <Box gap={9}>
            {gets.map((g) => (
              <Box key={g.key} row gap={10}>
                <Dot color={g.color} />
                <T k="small" flex>
                  {`${g.name}${/^\d/.test(g.sub) ? `, ${g.sub}` : ""}`}
                </T>
                <T k="small" w={600} sums>
                  {inPounds(g.grams)}
                </T>
              </Box>
            ))}
          </Box>
        ) : (
          <Box row wrap at="start" gap={20}>
            {gets.map((g) => (
              <Box key={g.key} style={{ minWidth: 130, flexGrow: 1, flexBasis: 0 }}>
                <Box row gap={8}>
                  <Dot color={g.color} />
                  <T k="small" w={600} style={{ flexShrink: 1 }}>
                    {g.name}
                  </T>
                </Box>
                <Box row at="end" gap={5}>
                  <Num size={38}>{String(Number(lbOf(g.grams).toFixed(2)))}</Num>
                  <T style={{ paddingBottom: 5 }}>lb</T>
                </Box>
                <T k="small" tone="soft">
                  {g.sub}
                </T>
              </Box>
            ))}
          </Box>
        )}
      </Card>
      <Box row={!isPhone} wrap gap={10} at="stretch">
        {now.states.map((_, i) => (
          <BatchLine key={String(i + 1)} plan={plan} now={now} number={i + 1} isLocked={!isNow} />
        ))}
      </Box>
      {c.range ? (
        <Hint icon="check" shade="green">{`Usual for this coffee: it loses ${usualSays(c.range)}.`}</Hint>
      ) : c.isBlend ? null : (
        <Hint icon="scale">
          Weigh six batches of it, before and after. Then this page says at once when one loses too much.
        </Hint>
      )}
      {c.batches === null && c.done.length === 0 ? (
        <Hint icon="info">
          {`Nobody has told us how much your roaster takes. That is why it is one batch of ${toWeigh(now.each, unit)} ${unit}.`}
        </Hint>
      ) : null}
      {c.madeOf.length > 1 ? (
        <T tone="soft">{w.list(c.madeOf.map((m) => `${m.name} ${w.percentShort(m.shareBps)}`))}</T>
      ) : null}
      {c.isBlend ? <OnlyTheirs plan={plan} coffee={c} /> : null}
      <CheckedOff plan={plan} now={now} />
    </Pane>
  );
}

/** Nobody else can buy it, so whatever changes about it is a matter between the two of them. */
function OnlyTheirs({ plan, coffee }: { readonly plan: RoastPlan; readonly coffee: CoffeeAtWork }) {
  const theirs = plan.businesses.filter((b) => b.lines.some((l) => l.name === coffee.name));
  return (
    <Rows inset={62}>
      {theirs.map((b) => (
        <Row
          key={b.number}
          title={b.company}
          sub={`Only for them. ${w.sentence(
            w.count(
              b.lines.filter((l) => l.name === coffee.name).reduce((n, l) => n + l.bags, 0),
              "bag",
            ),
          )} of 5 lb`}
          picture={<Tile icon="store" />}
          to={paths.business(b.number)}
        />
      ))}
    </Rows>
  );
}

function BatchLine({
  plan,
  now,
  number,
  isLocked,
}: {
  readonly plan: RoastPlan;
  readonly now: BatchesNow;
  readonly number: number;
  readonly isLocked: boolean;
}) {
  const { c } = useLook();
  const [unit] = useUnit();
  const isPhone = useShape() === "phone";
  const b = now.coffee.done.find((x) => x.number === number);
  const isWeighed = b?.state === "weighed" && b.greenGrams !== null && b.roastedGrams !== null;
  const loss = isWeighed
    ? lossSays(lbOf(b.greenGrams ?? 0), lbOf(b.roastedGrams ?? 0), now.coffee.range)
    : null;
  const sub = isWeighed
    ? `${weighed(b.greenGrams ?? 0, unit)} ${unit} in, ${weighed(b.roastedGrams ?? 0, unit)} ${unit} out`
    : b?.state === "in_work"
      ? `${weighed(b.greenGrams ?? now.each, unit)} ${unit} in. It is in the roaster`
      : b?.state === "checked"
        ? "Checked off, not weighed"
        : now.coffee.roasted
          ? "Roasted"
          : `Weigh ${toWeigh(now.each, unit)} ${unit}${now.inRoaster.length > 0 ? " while you wait" : ""}`;
  const isDone = now.states[number - 1] === "done";
  return (
    <Press
      to={paths.weigh(plan.on, now.coffee.id, number)}
      off={isLocked || (now.coffee.roasted && !b)}
      feel="card"
      round={byOs(24, 20)}
      style={{
        ...(isPhone ? {} : { width: 280, flexGrow: 1, maxWidth: "49.2%" }),
        backgroundColor: c.card,
        flexDirection: "row",
        alignItems: "center",
        gap: 14,
        minHeight: 72,
        paddingHorizontal: 18,
        paddingVertical: 12,
      }}
    >
      {b?.state === "in_work" ? (
        <Box
          w={36}
          h={36}
          round={18}
          at="center"
          spread="center"
          style={{ borderWidth: 2.5, borderColor: c.ink }}
        >
          <Icon name="flame" size={20} stroke={2.2} />
        </Box>
      ) : (
        <Tick on={isDone} size={36} />
      )}
      <Box flex>
        <T w={600} style={{ fontSize: 18, lineHeight: 23 }}>
          {batchWord(now, number).replace(/ of \d+$/, "")}
        </T>
        <T k="small" tone="soft">
          {sub}
        </T>
      </Box>
      {loss?.bps !== undefined && loss?.bps !== null ? (
        <T w={600} tone={loss.is === "more" ? "danger" : "ink"} sums>
          {`−${(loss.bps / 100).toFixed(1)}%`}
        </T>
      ) : null}
    </Press>
  );
}

/** Whoever does not weigh ticks a batch off, one after the other. */
function CheckedOff({ plan, now }: { readonly plan: RoastPlan; readonly now: BatchesNow }) {
  const { busy, wrong, run } = useTap();
  const [next] = now.waits;
  if (!next || phaseOf(plan) !== "now") return null;
  return (
    <View>
      <Wrong>{wrong}</Wrong>
      <Button
        kind="plain"
        busy={busy}
        onPress={() =>
          void run({ what: "batch_in", roast: plan.id, product: now.coffee.id, number: next, greenLb: null })
        }
      >
        {now.of > 1
          ? `Just check batch ${next} off, without a weight`
          : "Just check it off, without a weight"}
      </Button>
    </View>
  );
}
