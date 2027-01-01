import {
  answerStep,
  getWeek,
  getWeekSoFar,
  listShopCoffees,
  type NumbersStep,
  type SizeOfCoffee,
  whatItKeeps,
} from "@eightblocks/contracts";
import { paths as onTheWeb } from "@eightblocks/contracts/paths";
import { ask } from "@eightblocks/phone/api/ask";
import { renew, useAsk } from "@eightblocks/phone/api/query";
import { usePress } from "@eightblocks/phone/api/use-press";
import { Box } from "@eightblocks/phone/kit/box";
import { Button } from "@eightblocks/phone/kit/button";
import { Thumb } from "@eightblocks/phone/kit/coffee";
import { Wrong } from "@eightblocks/phone/kit/field";
import { useBack, useGoInstead } from "@eightblocks/phone/kit/go";
import { Icon } from "@eightblocks/phone/kit/icon";
import { StillComing } from "@eightblocks/phone/kit/loaded";
import { Card } from "@eightblocks/phone/kit/rows";
import { say } from "@eightblocks/phone/kit/say";
import { Sheet } from "@eightblocks/phone/kit/sheet";
import { T } from "@eightblocks/phone/kit/text";
import { useLook } from "@eightblocks/phone/look/look";
import { feel } from "@eightblocks/phone/platform/feel";
import * as w from "@eightblocks/words";
import { useLocalSearchParams } from "expo-router";
import { useRef } from "react";
import { saysWorth, worthOf } from "../coffees/price-rules";
import { Hint, Num } from "../kit/parts";
import { toOurs } from "../links";
import { paths } from "../paths";
import { useShop } from "../shop/shop";
import { whole } from "./parts";

/** One of the things for this week: why, the page that does it, and a quiet answer (6.3). */
export function ThingSheet() {
  const { n = "0", of: week } = useLocalSearchParams<{ n: string; of?: string }>();
  const { shop } = useShop();
  const of = useAsk(getWeek, { params: { shop }, query: week ? { week } : {} }, { keep: true });
  const now = of.data?.page?.steps[Number(n)];
  // After an answer the next one moves up to this place, and this sheet must not turn into another one while it closes.
  const first = useRef(now);
  first.current ??= now;
  const step = first.current;
  if (!of.data)
    return (
      <Sheet title="For this week">
        <StillComing of={[of]} />
      </Sheet>
    );
  if (!step)
    return (
      <Sheet title="For this week">
        <T k="body">That is done.</T>
      </Sheet>
    );
  return <Step step={step} />;
}

function Step({ step: s }: { readonly step: NumbersStep }) {
  const { shop, work, can } = useShop();
  const says = w.stepWords(s, work.today);
  const back = useBack(paths.week());
  const instead = useGoInstead();
  const { busy, wrong, run } = usePress();
  const { data: list } = useAsk(listShopCoffees, { params: { shop } }, { keep: true, when: can.manager });
  const id = "coffeeId" in s ? s.coffeeId : null;
  const coffee = list?.coffees.find((c) => c.id === id) ?? null;
  const isPrice = s.kind === "raise_price" && coffee !== null;
  const answer = () =>
    run(async () => {
      await ask(answerStep, {
        params: { shop },
        body: { kind: s.kind, about: s.about, answer: says.answer },
      });
      await renew(getWeek, getWeekSoFar);
      feel.done();
      say(`${says.after[0]}.`);
      back();
    });
  return (
    <Sheet
      title="For this week"
      footer={
        can.manager ? (
          <>
            <Wrong>{wrong}</Wrong>
            <Button
              large
              onPress={() =>
                instead(isPrice ? paths.price(coffee.id) : toOurs(`${onTheWeb.shop(shop)}${says.to}`, shop))
              }
            >
              {isPrice ? "Change the price" : says.button}
            </Button>
            <Button kind="plain" busy={busy} onPress={() => void answer()}>
              {says.quiet}
            </Button>
          </>
        ) : undefined
      }
    >
      <Box row gap={14}>
        {coffee ? <Thumb look={coffee.look} /> : null}
        <T k="h2" flex>
          {`${says.title}.`}
        </T>
      </Box>
      <T k="body" tone="soft">
        {says.text}
      </T>
      {isPrice ? <NowAndThen id={coffee.id} sizes={coffee.sizes} canLose={s.canLose} /> : null}
      {!isPrice && s.worthCents ? (
        <Hint icon="chart">{`That is about ${whole(s.worthCents)} more each week.`}</Hint>
      ) : null}
    </Sheet>
  );
}

const ONE_DOLLAR = 100;
/** The price today and a dollar more, and what each leaves. */
function NowAndThen({
  id,
  sizes,
  canLose,
}: {
  readonly id: string;
  readonly sizes: readonly SizeOfCoffee[];
  readonly canLose: number | null;
}) {
  const { shop } = useShop();
  const { c } = useLook();
  const size = w.mainSize({ sizes });
  const [now, then] = [size?.cents ?? 0, (size?.cents ?? 0) + ONE_DOLLAR];
  const keeps = (cents: number) => ({ params: { shop, id }, query: { grams: size?.grams ?? 340, cents } });
  const { data: a } = useAsk(whatItKeeps, keeps(now || ONE_DOLLAR), { fresh: 300, when: size !== null });
  const { data: b } = useAsk(whatItKeeps, keeps(then), { fresh: 300, when: size !== null });
  if (!size) return null;
  const worth = a?.keeps && b?.keeps ? worthOf(a.keeps.counter, b.keeps.counter) : null;
  const one = (name: string, cents: number, left: number | undefined, isNew: boolean) => (
    <Box flex gap={2}>
      <T k="small" tone="soft">
        {name}
      </T>
      <Num size={44} color={isNew ? c.link : c.ink}>
        {w.price(cents)}
      </Num>
      <T k="small" tone="soft">
        {left === undefined ? "" : `leaves ${w.usd(left)}`}
      </T>
    </Box>
  );
  return (
    <>
      <Card>
        <Box row gap={12}>
          {one("Now", now, a?.keeps?.counter, false)}
          <Icon name="next" size={22} color={c.soft} stroke={2} />
          {one("Then", then, b?.keeps?.counter, true)}
        </Box>
      </Card>
      {worth ? (
        <Hint icon="chart">
          {canLose !== null && worth.is === "dearer"
            ? `Even if 1 in ${worth.people + 1} people stays away, you keep more.`
            : saysWorth(worth)}
        </Hint>
      ) : null}
    </>
  );
}
