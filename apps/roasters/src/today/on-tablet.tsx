import { isNotOpenYet } from "@eightblocks/core/live";
import { Box } from "@eightblocks/phone/kit/box";
import { Loaded } from "@eightblocks/phone/kit/loaded";
import { Press } from "@eightblocks/phone/kit/press";
import { CARD_ROUND } from "@eightblocks/phone/kit/rows";
import { T } from "@eightblocks/phone/kit/text";
import { useLook } from "@eightblocks/phone/look/look";
import * as w from "@eightblocks/words";
import type { ReactNode } from "react";
import { ScrollView, View } from "react-native";
import { Badge } from "../kit/parts";
import { PersonCard } from "../kit/person-card";
import { useRoom, useScale, useShape } from "../kit/shape";
import { colorsIn, placeOf } from "../orders/cards";
import { byPerson } from "../orders/people";
import { paths } from "../paths";
import { NoSignalCard } from "../shop/no-signal";
import { useShop } from "../shop/shop";
import type { LineHere } from "../taps/after";
import { AtTheDoor } from "./at-the-door";
import { BigHalf } from "./big";
import { useDay } from "./day";
import type { DayShown, Hour, Stage } from "./matters";
import {
  FirstRows,
  HeldShown,
  heldOf,
  heldRow,
  SetupRows,
  SetupWords,
  setupTitle,
  TryItOnce,
  useSetup,
} from "./other-days";
import { DayRows, News, NextRoast, soonRows } from "./rows";
import { StageShown } from "./stage";
import { useUnfinishedRow } from "./unfinished-row";

/** Two halves: beside each other on a tablet that lies, below each other on one that stands. */
export function Halves({ first, children }: { readonly first: ReactNode; readonly children: ReactNode }) {
  const isWide = useShape() === "wide";
  const room = useRoom();
  const scale = useScale();
  const { c } = useLook();
  return (
    <View style={{ flex: 1, flexDirection: isWide ? "row" : "column", backgroundColor: c.page }}>
      {first}
      <ScrollView
        contentInsetAdjustmentBehavior="never"
        showsVerticalScrollIndicator={false}
        style={{ flex: 1 }}
        contentContainerStyle={{
          gap: 14,
          paddingTop: isWide ? room.top + 14 : 24,
          paddingBottom: room.bottom + 14,
          paddingLeft: isWide ? 32 * scale : room.left + 40 * scale,
          paddingRight: isWide ? 32 * scale : 40 * scale,
        }}
      >
        <NoSignalCard />
        {children}
      </ScrollView>
    </View>
  );
}

/** The left half when nothing is to be done now: words instead of a color. */
function QuietHalf({
  title,
  sub,
  children,
}: {
  readonly title: string;
  readonly sub?: string | undefined;
  readonly children?: ReactNode;
}) {
  const isWide = useShape() === "wide";
  const room = useRoom();
  const scale = useScale();
  const size = 76 * scale;
  return (
    <View style={isWide ? { width: "50%" } : {}}>
      <ScrollView
        contentInsetAdjustmentBehavior="never"
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{
          flexGrow: 1,
          gap: 14,
          paddingTop: room.top + (isWide ? 46 * scale : 12),
          paddingBottom: isWide ? room.bottom + 30 : 12,
          paddingLeft: room.left + (isWide ? 60 : 40) * scale,
          paddingRight: 36 * scale,
        }}
      >
        <T
          k="first"
          style={{ fontSize: size, lineHeight: size * 1.05, letterSpacing: -size * 0.04 }}
          maxFontSizeMultiplier={1.2}
        >
          {title}
        </T>
        {sub ? (
          <T k="h3" w={400} tone="soft" style={{ maxWidth: 480 }}>
            {sub}
          </T>
        ) : null}
        <View style={{ flexGrow: 1, minHeight: 12 }} />
        {children}
      </ScrollView>
    </View>
  );
}

const DateLine = () => {
  const { work } = useShop();
  const scale = useScale();
  return (
    <T k="h1" style={{ fontSize: 38 * scale, lineHeight: 44 * scale }}>
      {w.longDay(work.today)}
    </T>
  );
};

/** The day as it goes. The hour that is now has the ink. */
function Hours({ hours }: { readonly hours: readonly Hour[] }) {
  const { c, text } = useLook();
  if (hours.length === 0) return null;
  return (
    <Box bg={c.card} round={CARD_ROUND} px={22} py={6}>
      {hours.map((h, i) => {
        const inside = (
          <>
            <T
              sums
              w={500}
              tone={h.isNow ? "ink" : "soft"}
              style={{ width: 88 * Math.min(text, 1.5), fontSize: 17, lineHeight: 26 }}
            >
              {h.at}
            </T>
            <Box flex>
              <T w={h.isNow ? 700 : 500} style={{ fontSize: 19, lineHeight: 26 }}>
                {h.title}
              </T>
              {h.sub ? <T tone="soft">{h.sub}</T> : null}
            </Box>
            {h.isNow ? <Badge shade="ink">Now</Badge> : null}
          </>
        );
        const look = {
          flexDirection: "row",
          alignItems: "flex-start",
          gap: 14,
          paddingVertical: 13,
          ...(i > 0 ? { borderTopWidth: 1, borderColor: c.line } : {}),
        } as const;
        return h.to ? (
          <Press key={h.key} to={h.to} style={look}>
            {inside}
          </Press>
        ) : (
          <View key={h.key} style={look}>
            {inside}
          </View>
        );
      })}
    </Box>
  );
}

const MOST_CARDS = 8;
/** Who has a bag on the shelf, as their stickers look. */
function OnTheShelf({
  shelf,
  title = "On the shelf",
}: {
  readonly shelf: readonly LineHere[];
  readonly title?: string;
}) {
  const { text } = useLook();
  const people = byPerson(shelf);
  if (people.length === 0) return null;
  const more = people.length - MOST_CARDS;
  return (
    <Box gap={9}>
      <Box row spread="between" pt={4}>
        <T k="card" w={600}>
          {title}
        </T>
        <T tone="soft">{w.count(people.length, "person", "people")}</T>
      </Box>
      <Box row wrap gap={9} at="stretch">
        {people.slice(0, more === 1 ? MOST_CARDS + 1 : MOST_CARDS).map((p) => (
          <View key={p.key} style={{ width: 200 * Math.min(text, 1.6), flexGrow: 1, maxWidth: "100%" }}>
            <PersonCard
              name={p.name}
              size={21}
              lines={[]}
              colors={colorsIn(p.lines)}
              to={placeOf(p)}
              label={`${p.name}, ${w.list(p.lines.map((o) => o.coffees))}`}
            />
          </View>
        ))}
      </Box>
      {more > 1 ? (
        <Press to={paths.orders} style={{ minHeight: 44, justifyContent: "center" }}>
          <T w={600} tone="link">{`All ${people.length}`}</T>
        </Press>
      ) : null}
    </Box>
  );
}

export function DayOnTablet() {
  const { work } = useShop();
  const isOpen = !isNotOpenYet(work.state);
  return isOpen ? <Day /> : <Setup />;
}

const URGENT: readonly Stage["is"][] = ["here", "door", "stop", "late_roast", "late_ready"];
function Day() {
  const { work } = useShop();
  const held = heldOf(work);
  const { day, shown } = useDay(held !== null);
  const unfinished = useUnfinishedRow();
  const t = day.data;
  if (!t || !shown)
    return (
      <QuietHalf title={w.longDay(work.today)}>
        <Loaded of={day} needs="The day">
          {() => null}
        </Loaded>
      </QuietHalf>
    );
  if (t.fresh && !held)
    return (
      <Halves
        first={
          <QuietHalf title="You are open." sub="The first order comes in here, with a sound.">
            <TryItOnce testOrder={t.testOrder} />
          </QuietHalf>
        }
      >
        <FirstRows />
        {t.next ? <NextRoast next={t.next} /> : null}
      </Halves>
    );
  const isCalm = shown.stage.is === "calm";
  // Somebody waits for an answer now. That new orders wait can be read beside it.
  const isUrgent = URGENT.includes(shown.stage.is);
  const first =
    held && !isUrgent ? (
      <HeldShown held={held} of={BigHalf} />
    ) : isCalm ? (
      <QuietHalf
        title={shown.rows.length === 0 ? "Nothing waits for you." : "Nothing is urgent."}
        sub={
          shown.stage.is === "calm" && shown.stage.isClosedToday
            ? shown.rows.length === 0
              ? "You are closed today, and everybody has their bags."
              : "You are closed today."
            : undefined
        }
      >
        {t.next ? <NextRoast next={t.next} /> : null}
      </QuietHalf>
    ) : (
      <StageShown stage={shown.stage} of={BigHalf} needsCode={t.needsCode} />
    );
  return (
    <Halves first={first}>
      <DateLine />
      {held && !isUrgent ? (
        <T k="h2">{isCalm && shown.rows.length === 0 ? "Nothing waits for you" : "Paid orders go on"}</T>
      ) : null}
      {held && isUrgent ? <DayRows rows={[heldRow(held, work)]} /> : null}
      <AtTheDoor stage={shown.stage} />
      <Rest shown={shown} isHeld={held !== null && !isUrgent} />
      <DayRows rows={[...unfinished, ...soonRows(t.soon, work)]} />
      {t.next && (held || !isCalm) && !shown.hours.some((h) => h.key === "orders") ? (
        <NextRoast next={t.next} />
      ) : null}
      {isCalm ? <News /> : null}
    </Halves>
  );
}

/** The right half: at the counter it is the shelf, otherwise the hours of the day. */
function Rest({ shown, isHeld }: { readonly shown: DayShown; readonly isHeld: boolean }) {
  const { work } = useShop();
  const { stage, rows, shelf, hours } = shown;
  const isAtCounter =
    stage.is === "here" || stage.is === "count" || (stage.is === "calm" && shelf.length > 0);
  if (stage.is === "late_ready")
    return (
      <>
        <OnTheShelf shelf={stage.lines} title="Who waits" />
        <T k="small" tone="soft">
          If nobody answers, each of them can take the money back {w.hoursLong(work.promises.shopHours)} after
          the hour that you promised.
        </T>
        <DayRows rows={rows} />
      </>
    );
  if (isAtCounter)
    return (
      <>
        <DayRows rows={rows.filter((r) => r.shade)} />
        <OnTheShelf shelf={shelf} />
        <DayRows rows={rows.filter((r) => r.key !== "shelf" && !r.shade)} />
      </>
    );
  // What stands in the hours of the day does not stand there twice.
  const inHours = new Set(hours.map((h) => h.key));
  return (
    <>
      <DayRows rows={isHeld ? rows : rows.filter((r) => !inHours.has(r.key))} />
      {isHeld ? null : <Hours hours={hours} />}
    </>
  );
}

function Setup() {
  const { work } = useShop();
  const { setup, steps, left } = useSetup();
  return (
    <Halves
      first={
        <QuietHalf title={setupTitle(setup.data, left, work)}>
          <SetupWords setup={setup.data} left={left} all={steps.length} />
        </QuietHalf>
      }
    >
      <SetupRows />
    </Halves>
  );
}
