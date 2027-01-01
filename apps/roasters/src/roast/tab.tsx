import type { RoastPlan } from "@eightblocks/contracts";
import { Box } from "@eightblocks/phone/kit/box";
import { Button } from "@eightblocks/phone/kit/button";
import { useGo } from "@eightblocks/phone/kit/go";
import { Loaded } from "@eightblocks/phone/kit/loaded";
import { Page } from "@eightblocks/phone/kit/page";
import { Row, Rows } from "@eightblocks/phone/kit/rows";
import { useHoldsStill } from "@eightblocks/phone/kit/still";
import { T } from "@eightblocks/phone/kit/text";
import { byOs } from "@eightblocks/phone/look/os";
import * as w from "@eightblocks/words";
import { useIsFocused } from "expo-router";
import { useEffect, useRef } from "react";
import { View } from "react-native";
import { nextWeight } from "../counter/dark";
import { useStaysOn } from "../counter/stays-on";
import { PhoneSigns, ShopPill } from "../kit/bars";
import { useOpenIn } from "../kit/beside";
import { Cards, InTab, ListColumn } from "../kit/in-tab";
import { Pane } from "../kit/pane";
import { Hint, Tile } from "../kit/parts";
import { useShape } from "../kit/shape";
import { Empty } from "../orders/lists";
import { paths } from "../paths";
import { NoSignalCard, SaysNoSignal } from "../shop/no-signal";
import { renewWork } from "../shop/renew";
import { useShop } from "../shop/shop";
import { pageAt } from "../where";
import { AheadCard, AheadPane, AheadRows } from "./ahead";
import { useRoastOfTab, useUnit } from "./day";
import { OldPaper, usePaper } from "./paper";
import { Days, PlanCard, Total } from "./parts";
import { inPounds, isAllDone, leftOver, nextBatch, type Phase, phaseOf } from "./plan";
import { RoastedOnPhone, RoastedOnTablet, SomeIsRoasted } from "./roasted";
import { NextUp } from "./weigh";

/** The third tab: what to roast on which day, batch by batch (roasters 4). */
export function RoastTab() {
  return <SaysNoSignal>{useShape() === "phone" ? <OnPhone /> : <OnTablet />}</SaysNoSignal>;
}

/**
 * After the last batch the question "What came out of the roaster?" comes by itself, so nobody has to look for the button (rule 79). Whoever
 * closes it finds the button in blue.
 */
function useAsksAfterTheLast(plan: RoastPlan | undefined): boolean {
  const go = useGo();
  const isSeen = useIsFocused();
  /** This roast had an open batch while the page was there. */
  const hadOne = useRef<string | null>(null);
  const isNow = plan !== undefined && phaseOf(plan) === "now";
  const isDone = isNow && isAllDone(plan);
  const [id, on] = [plan?.id ?? null, plan?.on ?? ""];
  useEffect(() => {
    if (!isNow) return;
    if (!isDone) {
      hadOne.current = id;
      return;
    }
    if (hadOne.current !== id || !isSeen) return;
    hadOne.current = null;
    go(paths.allRoasted(on));
  }, [isNow, isDone, isSeen, id, on, go]);
  return isDone;
}

function OnPhone() {
  const { of, plan } = useRoastOfTab();
  const { work } = useShop();
  const [unit] = useUnit();
  const phase = plan ? phaseOf(plan) : null;
  const isDone = useAsksAfterTheLast(plan);
  useStaysOn(plan ? nextWeight(plan, unit) : null, phase === "now");
  return (
    <Page
      isTab
      leave="none"
      left={<ShopPill />}
      right={<PhoneSigns />}
      title={
        phase === "roasted" && plan?.roastedAt
          ? `Roasted at ${w.time(plan.roastedAt, work.timeZone)}.`
          : "Roast"
      }
      gap={12}
      onRefresh={renewWork}
      footer={
        isDone && plan ? (
          // "Scan" stands at its right.
          <Box style={{ paddingRight: byOs(72, 118) }}>
            <EverythingIsRoasted plan={plan} isDone />
          </Box>
        ) : undefined
      }
    >
      <NoSignalCard />
      <Loaded of={of} needs="The roast plan" gone={<NoRoast />}>
        {() =>
          plan ? (
            <>
              <Days plan={plan} today={work.today} />
              <Main plan={plan} phase={phaseOf(plan)} />
            </>
          ) : null
        }
      </Loaded>
    </Page>
  );
}

/** A shop without roast days, or without one ahead. */
function NoRoast() {
  return (
    <Box gap={16}>
      <Empty title="Say on which days you roast.">Then people can order for them.</Empty>
      <Rows inset={62}>
        <Row title="Roast days" picture={<Tile icon="calendar" />} to={paths.roastDays} />
        <Row title="Roast log" picture={<Tile icon="scale" />} to={paths.roastLog} />
      </Rows>
    </Box>
  );
}

function Main({ plan, phase }: { readonly plan: RoastPlan; readonly phase: Phase }) {
  switch (phase) {
    case "roasted":
      return <RoastedOnPhone plan={plan} />;
    case "off":
      return <CalledOff plan={plan} />;
    case "ahead":
      return (
        <>
          <AheadCard plan={plan} />
          <Coffees plan={plan} on={null} />
          <AheadRows plan={plan} />
        </>
      );
    case "now":
      return (
        <>
          <SomeIsRoasted plan={plan} />
          <Total plan={plan} />
          <OldPaper plan={plan} what="plan" />
          <WhyOdd plan={plan} />
          <Coffees plan={plan} on={null} />
          <NowRows plan={plan} />
          {plan.coffees.length > 0 && !isAllDone(plan) ? <EverythingIsRoasted plan={plan} /> : null}
        </>
      );
  }
}

function PrintThePlan({ plan }: { readonly plan: RoastPlan }) {
  const { print } = usePaper(plan, "plan");
  return (
    <Button kind="soft" large narrow icon="printer" label="Print the plan" onPress={print}>
      Print
    </Button>
  );
}

/** Gray until the last batch has its tick. A shop that does not weigh presses it at any time. */
function EverythingIsRoasted({
  plan,
  isDone = false,
}: {
  readonly plan: RoastPlan;
  readonly isDone?: boolean;
}) {
  return (
    <Button large kind={isDone ? "main" : "soft"} to={paths.allRoasted(plan.on)}>
      Everything is roasted
    </Button>
  );
}

function CalledOff({ plan }: { readonly plan: RoastPlan }) {
  return (
    <>
      <Empty title="This roast does not take place.">
        {`Everybody who had ordered for ${w.longDay(plan.on)} was asked what they want instead.`}
      </Empty>
      <Rows inset={62}>
        <Row title="All roast days" picture={<Tile icon="calendar" />} to={paths.roastDays} />
      </Rows>
    </>
  );
}

/** What is unusual about a roast has a line of its own (rule 50). */
function WhyOdd({ plan }: { readonly plan: RoastPlan }) {
  const rest = leftOver(plan).map((x) => `${inPounds(x.grams)} of ${w.shortCoffee(x.name)}`);
  return (
    <>
      <WhyThisDay plan={plan} />
      {rest.length > 0 ? (
        <Hint icon="flame">
          {`The smallest batch of your roaster is more than what was ordered. About ${w.list(rest)} will be left over, for your shelf or as ready bags.`}
        </Hint>
      ) : null}
    </>
  );
}
/** It was moved, it is late, or the regular orders are on their way into it. */
function WhyThisDay({ plan }: { readonly plan: RoastPlan }) {
  const { work } = useShop();
  if (plan.isClosing)
    return <Hint icon="clock">Orders have just closed. In a minute the regular orders are in it, too.</Hint>;
  if (plan.on < work.today)
    return (
      <Hint icon="clock" shade="amber">
        {`It was planned for ${w.longDay(plan.on)}, and nobody has said that it is roasted.`}
      </Hint>
    );
  if (plan.movedFrom) return <Hint icon="undo">{`It was moved from ${w.longDay(plan.movedFrom)}.`}</Hint>;
  return null;
}

function Coffees({ plan, on }: { readonly plan: RoastPlan; readonly on: string | null }) {
  const { work, can } = useShop();
  if (plan.coffees.length === 0)
    return (
      <Empty title={`Nobody has ordered for ${w.when(plan.on, work.today)}.`}>
        {can.manager
          ? "Roast for your own shelf, or call it off."
          : "What people order stands here, coffee by coffee."}
      </Empty>
    );
  return (
    <Cards gap={10}>
      {plan.coffees.map((c) => (
        <PlanCard key={c.id} plan={plan} coffee={c} on={c.id === on} />
      ))}
    </Cards>
  );
}

function NowRows({ plan }: { readonly plan: RoastPlan }) {
  const { print } = usePaper(plan, "plan");
  return (
    <Rows inset={62}>
      {plan.addable.length > 0 ? (
        <Row
          title="Another coffee"
          sub="For your own bags"
          picture={<Tile icon="plus" />}
          to={paths.amounts(plan.on)}
        />
      ) : null}
      <Row
        title="Roast log"
        sub="What went in, and what came out"
        picture={<Tile icon="scale" />}
        to={paths.roastLog}
      />
      <Row title="Print the plan" picture={<Tile icon="printer" />} onPress={print} />
      <Row title="All roast days" picture={<Tile icon="calendar" />} to={paths.roastDays} />
    </Rows>
  );
}

function OnTablet() {
  const { of, plan } = useRoastOfTab();
  const { work } = useShop();
  const [unit] = useUnit();
  const open = useOpenIn("roast").at(-1);
  const phase = plan ? phaseOf(plan) : null;
  useStaysOn(plan ? nextWeight(plan, unit) : null, phase === "now");
  useAsksAfterTheLast(plan);
  const shown = open ? (pageAt(open)?.params.coffee ?? null) : null;
  const next = plan && phase === "now" ? nextBatch(plan, unit) : null;
  const on = shown ?? next?.now.coffee.id ?? null;
  useHoldsStill(plan ? `${next?.now.coffee.id} ${next?.number}` : null);
  if (!plan)
    return (
      <InTab
        tab="roast"
        first={
          <Pane title="Roast" gap={16}>
            <Loaded of={of} needs="The roast plan" gone={<NoRoast />}>
              {() => null}
            </Loaded>
          </Pane>
        }
      />
    );
  if (phase === "roasted") return <InTab tab="roast" first={<RoastedOnTablet key={plan.id} plan={plan} />} />;
  const list = (
    <ListColumn
      gap={10}
      foot={
        phase === "now" && plan.coffees.length > 0 ? (
          <Box row gap={10}>
            <View style={{ flex: 1 }}>
              <EverythingIsRoasted plan={plan} />
            </View>
            <PrintThePlan plan={plan} />
          </Box>
        ) : undefined
      }
    >
      <Days plan={plan} today={work.today} />
      {phase === "now" ? <SomeIsRoasted plan={plan} /> : null}
      {phase === "now" ? <Total plan={plan} /> : null}
      {phase === "now" ? <OldPaper plan={plan} what="plan" /> : null}
      <WhyOdd plan={plan} />
      {phase === "off" ? <CalledOff plan={plan} /> : <Coffees plan={plan} on={on} />}
      {phase === "ahead" ? <AheadRows plan={plan} /> : null}
      {phase === "now" ? (
        <Rows inset={62}>
          {plan.addable.length > 0 ? (
            <Row title="Another coffee" picture={<Tile icon="plus" />} to={paths.amounts(plan.on)} />
          ) : null}
          <Row title="Roast log" picture={<Tile icon="scale" />} to={paths.roastLog} />
          <Row title="All roast days" picture={<Tile icon="calendar" />} to={paths.roastDays} />
        </Rows>
      ) : null}
    </ListColumn>
  );
  return (
    <InTab
      tab="roast"
      list={list}
      first={
        phase === "now" ? (
          <NextUp plan={plan} />
        ) : phase === "off" ? (
          <Pane tall>
            <View style={{ flexGrow: 1 }} />
            <T k="first">It is called off.</T>
            <View style={{ flexGrow: 2 }} />
          </Pane>
        ) : (
          <AheadPane plan={plan} />
        )
      }
    />
  );
}
