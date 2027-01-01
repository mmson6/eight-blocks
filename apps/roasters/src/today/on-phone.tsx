import { isNotOpenYet } from "@eightblocks/core/live";
import { Box } from "@eightblocks/phone/kit/box";
import { Loaded } from "@eightblocks/phone/kit/loaded";
import { Page } from "@eightblocks/phone/kit/page";
import { Card } from "@eightblocks/phone/kit/rows";
import { T } from "@eightblocks/phone/kit/text";
import * as w from "@eightblocks/words";
import { BelowTheScan, PhoneSigns, ShopPill } from "../kit/bars";
import { NoSignalCard } from "../shop/no-signal";
import { renewWork } from "../shop/renew";
import { useShop } from "../shop/shop";
import { AtTheDoor } from "./at-the-door";
import { BigCard } from "./big";
import { useDay } from "./day";
import {
  FirstRows,
  HeldShown,
  heldOf,
  SetupRows,
  SetupWords,
  setupTitle,
  TryItOnce,
  useSetup,
} from "./other-days";
import { DayRows, News, NextRoast, soonRows } from "./rows";
import { StageShown } from "./stage";
import { useUnfinishedRow } from "./unfinished-row";

/** Today on a phone: one card, and what else waits below it. */
export function DayOnPhone() {
  const { work } = useShop();
  const isOpen = !isNotOpenYet(work.state);
  return isOpen ? <Day /> : <Setup />;
}

function Day() {
  const { work } = useShop();
  const { day, shown } = useDay();
  const unfinished = useUnfinishedRow();
  const held = heldOf(work);
  const today = day.data;
  const isFirst = today?.fresh === true && held === null;
  return (
    <Page
      isTab
      leave="none"
      left={<ShopPill />}
      right={<PhoneSigns />}
      title={isFirst ? "You are open." : w.longDay(work.today)}
      sub={isFirst ? "The first order comes in here, with a sound." : undefined}
      gap={16}
      onRefresh={renewWork}
    >
      <NoSignalCard />
      <Loaded of={day} needs="The day">
        {(t) =>
          isFirst ? (
            <Box gap={16}>
              <TryItOnce testOrder={t.testOrder} />
              <FirstRows />
            </Box>
          ) : shown ? (
            <Box gap={16}>
              {held ? <HeldShown held={held} of={BigCard} /> : null}
              {shown.stage.is === "calm" ? (
                <Calm
                  isClosed={shown.stage.isClosedToday}
                  hasRows={shown.rows.length > 0}
                  isHeld={held !== null}
                />
              ) : (
                <>
                  {held ? <T k="h2">Paid orders go on</T> : null}
                  <StageShown stage={shown.stage} of={BigCard} needsCode={t.needsCode} />
                  <AtTheDoor stage={shown.stage} />
                </>
              )}
              <DayRows rows={[...unfinished, ...shown.rows, ...soonRows(t.soon, work)]} />
              {t.next ? <NextRoast next={t.next} /> : null}
              {shown.stage.is === "calm" ? <News /> : null}
            </Box>
          ) : null
        }
      </Loaded>
      <BelowTheScan />
    </Page>
  );
}

/** Nothing is to be done now (2.3). With a line below it, it is not nothing. */
function Calm({
  isClosed,
  hasRows,
  isHeld,
}: {
  readonly isClosed: boolean;
  readonly hasRows: boolean;
  readonly isHeld: boolean;
}) {
  if (hasRows) return isHeld ? <T k="h2">Paid orders go on</T> : null;
  if (isHeld) return null;
  return (
    <Card p={22} gap={6}>
      <T k="heroSmall">Nothing waits for you.</T>
      <T k="body" tone="soft">
        {isClosed ? "You are closed today, and everybody has their bags." : "Everybody has their bags."}
      </T>
    </Card>
  );
}

function Setup() {
  const { work } = useShop();
  const { setup, steps, left } = useSetup();
  return (
    <Page
      isTab
      leave="none"
      left={<ShopPill />}
      right={<PhoneSigns />}
      title={setupTitle(setup.data, left, work)}
      gap={18}
    >
      <SetupWords setup={setup.data} left={left} all={steps.length} />
      <SetupRows />
    </Page>
  );
}
