import { getTaste, home, saveTaste, type TasteAnswers, type TastePage } from "@eightblocks/contracts";
import { ask } from "@eightblocks/phone/api/ask";
import { know, renew, useAsk } from "@eightblocks/phone/api/query";
import { useAtOnce } from "@eightblocks/phone/api/use-at-once";
import { Box } from "@eightblocks/phone/kit/box";
import { Button } from "@eightblocks/phone/kit/button";
import { Wrong } from "@eightblocks/phone/kit/field";
import { useGo } from "@eightblocks/phone/kit/go";
import { Loaded } from "@eightblocks/phone/kit/loaded";
import { Page } from "@eightblocks/phone/kit/page";
import { Card, Row, Rows } from "@eightblocks/phone/kit/rows";
import { T } from "@eightblocks/phone/kit/text";
import { fieldOf } from "@eightblocks/phone/look/colors";
import { useLook } from "@eightblocks/phone/look/look";
import { useMe } from "@eightblocks/phone/me/me";
import { keep } from "@eightblocks/phone/platform/kept-value";
import * as w from "@eightblocks/words";
import { View } from "react-native";
import { paths } from "../paths";
import { useTasteKept } from "../start/taste-kept";

const FAMILIES = ["fruity_bright", "chocolate_nutty", "bold_dark"] as const;
const BAR = { fruity_bright: "raspberry", chocolate_nutty: "hazelnut", bold_dark: "chocolate" } as const;

/** What somebody likes, from their answers and their last bags (App 8.8). Without an account the answers stay on the phone. */
export function MyTasteScreen() {
  const me = useMe();
  const page = useAsk(getTaste, {}, { keep: true, when: Boolean(me) });
  const [here, setHere] = useTasteKept();
  const { wrong, save } = useAtOnce();
  if (me === null)
    return (
      <Page title="My taste" sub="It stays on this phone" home={paths.you}>
        <Answers answers={here} onChange={setHere} />
        <AskAgain answers={here} />
      </Page>
    );
  const change = (answers: TasteAnswers) => {
    const before = page.data;
    if (!before) return;
    know(getTaste, {}, { ...before, answers });
    save(
      async () => {
        await ask(saveTaste, { body: answers });
        await renew(getTaste, home);
      },
      () => void renew(getTaste),
    );
  };
  return (
    <Page title="My taste" sub={learnedFrom(page.data)} home={paths.you} onRefresh={page.refetch}>
      <Loaded of={page}>
        {(t) => (
          <>
            {t.taste ? <Bars likes={t.likes} /> : null}
            <Wrong>{wrong}</Wrong>
            <Answers answers={t.answers} onChange={change} />
            <AskAgain answers={t.answers} />
          </>
        )}
      </Loaded>
    </Page>
  );
}

/** "Learned from 8 bags and your answers" */
export function learnedFrom(t: TastePage | undefined): string | undefined {
  if (!t) return undefined;
  const bags = t.fromOrders && t.bags > 0 ? w.count(t.bags, "bag") : null;
  const answers = t.answers.family ? "your answers" : null;
  const from = [bags, answers].filter((x) => x !== null);
  return from.length > 0
    ? `Learned from ${from.join(" and ")}`
    : "Three questions, and we know where to begin";
}

function Bars({ likes }: { readonly likes: TastePage["likes"] }) {
  const { c } = useLook();
  return (
    <Card gap={14}>
      {FAMILIES.map((f) => (
        <Box
          key={f}
          gap={8}
          accessible
          accessibilityLabel={`${w.taste(f)}, ${Math.round((likes[f] ?? 0) * 100)} of 100`}
        >
          <T k="row" w={600}>
            {w.taste(f)}
          </T>
          <View style={{ height: 10, borderRadius: 5, backgroundColor: c.fill, overflow: "hidden" }}>
            <View
              style={{
                height: 10,
                borderRadius: 5,
                width: `${Math.max(4, Math.round((likes[f] ?? 0) * 100))}%`,
                backgroundColor: fieldOf(BAR[f]).field,
              }}
            />
          </View>
        </Box>
      ))}
    </Card>
  );
}

function Answers({
  answers: a,
  onChange,
}: {
  readonly answers: TasteAnswers;
  readonly onChange: (next: TasteAnswers) => void;
}) {
  const lasts = Object.entries(w.BAG_LASTS).map(([days, [name]]) => ({ days: Number(days), name }));
  return (
    <Rows>
      <Row
        title="You brew"
        end={a.brew ? w.BREW_WAYS[a.brew][0] : "Not said"}
        choices={(Object.keys(w.BREW_WAYS) as (keyof typeof w.BREW_WAYS)[]).map((key) => ({
          name: w.BREW_WAYS[key][0],
          on: a.brew === key,
          run: () => onChange({ ...a, brew: key }),
        }))}
      />
      <Row
        title="A bag lasts you"
        end={a.bagLastsDays ? w.sentence(w.bagLasts(a.bagLastsDays)) : "Not said"}
        choices={lasts.map(({ days, name }) => ({
          name,
          on: a.bagLastsDays === days,
          run: () => onChange({ ...a, bagLastsDays: days }),
        }))}
      />
    </Rows>
  );
}

function AskAgain({ answers }: { readonly answers: TasteAnswers }) {
  const go = useGo();
  const isFirst = answers.family === null;
  return (
    <Button
      kind={isFirst ? "main" : "soft"}
      onPress={() => {
        keep("taste", answers);
        go(paths.startTaste(1, true));
      }}
    >
      {isFirst ? "Answer the questions" : "Answer the questions again"}
    </Button>
  );
}
