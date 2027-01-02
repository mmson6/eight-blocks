import { answerHere, type Waiting } from "@eightblocks/contracts";
import { OPENS_IN_MINUTES, placeOf } from "@eightblocks/core/live";
import { ask, wentWrong } from "@eightblocks/phone/api/ask";
import { Box } from "@eightblocks/phone/kit/box";
import { Button } from "@eightblocks/phone/kit/button";
import { BagPicture } from "@eightblocks/phone/kit/coffee";
import { Wrong } from "@eightblocks/phone/kit/field";
import { useGo } from "@eightblocks/phone/kit/go";
import { Icon } from "@eightblocks/phone/kit/icon";
import { Press } from "@eightblocks/phone/kit/press";
import { say } from "@eightblocks/phone/kit/say";
import { SignsAbove } from "@eightblocks/phone/kit/signs";
import { useHoldsStill } from "@eightblocks/phone/kit/still";
import { On, T } from "@eightblocks/phone/kit/text";
import { type Field, fieldOf } from "@eightblocks/phone/look/colors";
import { useLook } from "@eightblocks/phone/look/look";
import { byOs } from "@eightblocks/phone/look/os";
import * as w from "@eightblocks/words";
import { usePathname } from "expo-router";
import { type ReactNode, useEffect, useMemo, useRef } from "react";
import { ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useNow } from "../kit/clock";
import { ClockLine } from "../kit/clock-line";
import { useScale, useShape } from "../kit/shape";
import { letterOf, WITH_THE_READY } from "../orders/hand";
import { paths } from "../paths";
import { ring } from "../platform/ring-sound";
import { useHere } from "../shop/here";
import { askPulse, beat, serverNow } from "../shop/pulse";
import { useShop } from "../shop/shop";
import { useTablet } from "../shop/tablet";
import { handOver, useTap } from "../taps/use-tap";
import { useAmber } from "../today/big";
import { lookOf, theirPage, whatOf } from "../today/stage";
import { useWork } from "../today/work";
import { useAtRest } from "./at-rest";
import { close, openAgain, useClosed } from "./closed";
import { isBeingAnswered, keyOf, type Ring, ringFor, soundAt } from "./rules";
import { wake } from "./touch";

const SIDE_BY_SIDE = 3;

const NOBODY = { page: null, isLine: false };
/**
 * Somebody has pressed "I am here": it rings until somebody taps (roasters 9.3, 12.5, 12.16). `isLine`: only at the top, because somebody is in the
 * middle of something. No page: nobody waits.
 */
export function useRing(): { readonly page: ReactNode; readonly isLine: boolean } {
  const { pulse } = beat.useNow();
  const all = useHere();
  const device = useTablet();
  const atRest = useAtRest();
  const path = usePathname();
  // biome-ignore lint/correctness/useExhaustiveDependencies: the moment in which this page was opened
  const openedAt = useMemo(() => serverNow(), [path]);
  const here = all.filter((h) => !isBeingAnswered(h, path, openedAt));
  const now = ringFor({ here, device, atRest, now: serverNow(), closed: useClosed() });
  useSounds(now);
  // It lies down over whatever somebody was about to press.
  useHoldsStill([now.shows, ...now.who.map(keyOf)].join());
  useTestRing(device?.kind === "tablet" ? (pulse?.device?.ringAskedAt ?? null) : null);
  const [first] = now.who;
  if (now.shows === "none" || !first) return NOBODY;
  if (now.shows === "line")
    return { page: <Line key={keyOf(first)} who={first} more={now.who.length - 1} />, isLine: true };
  const page =
    now.who.length === 1 ? (
      <One key={keyOf(first)} who={first} />
    ) : (
      <Several all={now.who.slice(0, SIDE_BY_SIDE)} more={now.who.length - SIDE_BY_SIDE} />
    );
  return { page, isLine: false };
}

/** Every 15 seconds, four times. Somebody new begins again from the first one. */
function useSounds({ who, sounds }: Ring): void {
  const newest = who.at(-1);
  const key = newest && sounds !== "none" ? keyOf(newest) : null;
  useEffect(() => {
    if (key === null) return;
    const from = Date.now();
    let last = -1;
    const turn = () => {
      const nth = soundAt(Date.now() - from, sounds);
      if (nth === null || nth === last) return;
      last = nth;
      ring("here");
    };
    turn();
    const timer = setInterval(turn, 500);
    return () => clearInterval(timer);
  }, [key, sounds]);
}

const JUST_NOW_MS = 60_000;
/** Ana wants to hear it once, from her own phone. */
function useTestRing(askedAt: string | null): void {
  const heard = useRef<string | null>(null);
  useEffect(() => {
    if (!askedAt || heard.current === askedAt) return;
    heard.current = askedAt;
    if (serverNow() - Date.parse(askedAt) < JUST_NOW_MS) ring("here");
  }, [askedAt]);
}

/** One tap for whoever waits. It ends the ring on every device. */
function useAnswer() {
  const { shop } = useShop();
  const needsCode = useWork().day.data?.needsCode ?? false;
  const go = useGo();
  const { busy, wrong, run } = useTap();
  const answer = (h: Waiting, how: "one_minute" | "opens_soon") => {
    wake();
    close(h);
    void ask(answerHere, { params: { shop, id: h.id }, body: { answer: how } })
      .catch((error: unknown) => {
        // At the counter they see whoever comes. At the door they would read nothing, and go.
        if (how !== "opens_soon") return;
        openAgain(h);
        say(wentWrong(error));
      })
      .then(() => askPulse(shop));
  };
  /** `isOnly`: nobody else waits, so the page of the order comes next. There it can be taken back. */
  const give = async (h: Waiting, isOnly: boolean) => {
    wake();
    const numbers = h.orders.map((o) => o.number);
    // A code, a bag that has to stay, or one that nobody finds: that has a page of its own.
    const isPlain = h.kind === "counter" && !needsCode && h.orders.every((o) => !o.stopped);
    if (!isPlain || !(await run(handOver(numbers)))) {
      close(h);
      return go(theirPage(h));
    }
    close(h);
    if (isOnly) return go(theirPage(h));
    say({
      text: `${w.firstName(h.name)} has the coffee.`,
      action: {
        name: "Undo",
        run: async () => {
          for (const number of numbers) if (!(await run({ what: "undo_hand_over", number }))) return;
        },
      },
    });
  };
  return { busy, wrong, answer, give };
}

const useFieldOf = (h: Waiting): Field => {
  const amber = useAmber();
  return h.kind === "door" ? amber : fieldOf(lookOf(h).color);
};
/** Where to look. A ready bag that was bought a moment ago stands with those that anybody can buy, and has no name on it yet. */
const whereFor = (h: Waiting) => {
  const isLoose = h.orders.filter((o) => placeOf(o.state).is === "from_the_shelf").length;
  if (isLoose === h.orders.length) return `Look ${WITH_THE_READY}`;
  return `Look under ${letterOf(h.name)}${isLoose > 0 ? `, and ${WITH_THE_READY}` : ""}`;
};
const bagsIn = (h: Waiting) => h.orders.flatMap((o) => o.coffees).reduce((n, c) => n + c.quantity, 0);
/** "1 bag of Guji Hambela, 12 oz, whole bean" */
const saysWhat = (h: Waiting) => {
  const n = bagsIn(h);
  return n === 1
    ? `1 bag of ${whatOf(h)}`
    : h.orders.flatMap((o) => o.coffees).length === 1
      ? whatOf(h)
      : `${n} bags: ${whatOf(h)}`;
};
/** "Dana\nK." stands in two lines, so that the letters can be as large as a hand. */
const inTwo = (name: string) => name.trim().replace(/\s+(\S+)$/, "\n$1");
const LETTER = 0.58;
/** Between two people whose coffees have the same color. */
const EDGE = "rgba(0,0,0,0.12)";

/** The whole screen in the color of the coffee, to be read from the other end of the shop. */
function One({ who: h }: { readonly who: Waiting }) {
  const { width, height } = useLook();
  const insets = useSafeAreaInsets();
  const scale = useScale();
  const isUpright = useShape() === "upright";
  const field = useFieldOf(h);
  const { busy, wrong, answer, give } = useAnswer();
  const name = inTwo(h.name);
  const longest = Math.max(...name.split("\n").map((x) => x.length));
  const size = Math.min(208 * scale, (width * (isUpright ? 0.86 : 0.62)) / (longest * LETTER));
  const isDoor = h.kind === "door";
  const first = w.firstName(h.name);
  return (
    <On field={field}>
      <View
        role="alertdialog"
        aria-label={isDoor ? `${first} stands at your door` : `${h.name} is at the counter`}
        accessibilityViewIsModal
        style={{ position: "absolute", inset: 0, backgroundColor: field.field, overflow: "hidden" }}
      >
        <SignsAbove white={field.ink === "#FFFFFF"} />
        {isDoor ? null : (
          <View
            aria-hidden
            pointerEvents="none"
            style={{ position: "absolute", right: -20, bottom: -height * (isUpright ? 0.06 : 0.2) }}
          >
            <BagPicture look={lookOf(h)} height={isUpright ? height * 0.56 : height * 0.96} />
          </View>
        )}
        <ScrollView
          contentInsetAdjustmentBehavior="never"
          contentContainerStyle={{
            flexGrow: 1,
            paddingTop: insets.top + 34 * scale,
            paddingBottom: Math.max(insets.bottom, 18) + 26 * scale,
            paddingHorizontal: 56 * scale,
          }}
        >
          <Box row gap={12}>
            <Icon name={h.kind === "not_found" ? "search" : "pin"} size={34 * scale} stroke={2.2} />
            <T w={600} style={{ fontSize: 32 * scale, lineHeight: 40 * scale, flexShrink: 1 }}>
              {isDoor
                ? "At your door, and it is closed"
                : h.kind === "not_found"
                  ? "Still here, and nobody finds the bag"
                  : "At the counter now"}
            </T>
          </Box>
          <T
            k="hero"
            w={byOs(700, 600)}
            maxFontSizeMultiplier={1}
            style={{
              fontSize: size,
              lineHeight: size * 0.94,
              letterSpacing: -size * 0.05,
              marginTop: 18 * scale,
              marginLeft: -size * 0.04,
            }}
          >
            {name}
          </T>
          <Box gap={4} pt={28 * scale} style={{ maxWidth: isUpright ? "100%" : "62%" }}>
            <T w={700} style={{ fontSize: 28 * scale, lineHeight: 35 * scale }}>
              {isDoor ? "Your hours say that you are open now." : saysWhat(h)}
            </T>
            {isDoor ? null : (
              <T tone="soft" style={{ fontSize: 23 * scale, lineHeight: 30 * scale }}>
                {`Paid. ${whereFor(h)}.`}
              </T>
            )}
          </Box>
          <View style={{ flexGrow: 1, minHeight: 24 }} />
          <Wrong>{wrong}</Wrong>
          <Box row wrap gap={14}>
            {isDoor ? (
              <Large
                onPress={() => answer(h, "opens_soon")}
              >{`We open in ${OPENS_IN_MINUTES} minutes`}</Large>
            ) : (
              <Large busy={busy} onPress={() => void give(h, true)}>
                {h.kind === "not_found" ? "Look for it" : "Hand over"}
              </Large>
            )}
            <Large isPale onPress={() => answer(h, "one_minute")}>
              One minute
            </Large>
          </Box>
        </ScrollView>
      </View>
    </On>
  );
}

/** A button as large as a hand with a glove. */
function Large({
  children,
  onPress,
  isPale = false,
  busy = false,
}: {
  readonly children: string;
  readonly onPress: () => void;
  readonly isPale?: boolean;
  readonly busy?: boolean;
}) {
  const scale = useScale();
  return (
    <View style={{ minWidth: isPale ? 0 : 250 * scale }}>
      <Button kind={isPale ? "pale" : "dark"} huge busy={busy} onPress={onPress}>
        {children}
      </Button>
    </View>
  );
}

/** Two or three at once, side by side. On a tablet that stands one below the other. */
function Several({ all, more }: { readonly all: readonly Waiting[]; readonly more: number }) {
  const insets = useSafeAreaInsets();
  const isUpright = useShape() === "upright";
  const { answer } = useAnswer();
  const [first] = all;
  return (
    <View
      role="alertdialog"
      aria-label={`${all.length + Math.max(0, more)} people are at the counter`}
      accessibilityViewIsModal
      style={{ position: "absolute", inset: 0, flexDirection: isUpright ? "column" : "row" }}
    >
      {all.map((h, i) => (
        <Column key={keyOf(h)} who={h} isUpright={isUpright} isFirst={i === 0} />
      ))}
      {first ? (
        <On field={fieldOf(lookOf(all.at(isUpright ? 0 : -1) ?? first).color)}>
          <Box row gap={12} style={{ position: "absolute", right: 24, top: insets.top + 12 }}>
            {more > 0 ? <T w={600}>{`and ${more} more`}</T> : null}
            <Button
              kind="pale"
              narrow
              onPress={() => {
                for (const h of all) answer(h, "one_minute");
              }}
            >
              One minute
            </Button>
          </Box>
        </On>
      ) : null}
    </View>
  );
}
function Column({
  who: h,
  isUpright,
  isFirst,
}: {
  readonly who: Waiting;
  readonly isUpright: boolean;
  readonly isFirst: boolean;
}) {
  const { work } = useShop();
  const { width, large } = useLook();
  const insets = useSafeAreaInsets();
  const scale = useScale();
  const field = useFieldOf(h);
  const { busy, wrong, answer, give } = useAnswer();
  const name = isUpright ? h.name : inTwo(h.name);
  const longest = Math.max(...name.split("\n").map((x) => x.length));
  const size = Math.min(78 * scale, width / (isUpright ? 1.6 : 3.5) / (longest * LETTER));
  const isDoor = h.kind === "door";
  return (
    <On field={field}>
      <View
        style={{
          flex: 1,
          backgroundColor: field.field,
          overflow: "hidden",
          // Two of them may have bought the same coffee.
          ...(isFirst ? {} : { [isUpright ? "borderTopWidth" : "borderLeftWidth"]: 1, borderColor: EDGE }),
        }}
      >
        {isDoor || large ? null : (
          <View
            aria-hidden
            pointerEvents="none"
            style={{ position: "absolute", right: -28 * scale, bottom: isUpright ? -30 : 110 * scale }}
          >
            <BagPicture look={lookOf(h)} height={(isUpright ? 250 : 330) * scale} />
          </View>
        )}
        <ScrollView
          contentInsetAdjustmentBehavior="never"
          contentContainerStyle={{
            flexGrow: 1,
            paddingTop: (isUpright && !isFirst ? 0 : insets.top) + (isUpright ? 22 : 82) * scale,
            paddingBottom: (isUpright ? 0 : Math.max(insets.bottom, 18)) + 20,
            paddingHorizontal: 28 * scale,
            gap: 6,
          }}
        >
          <T w={600} tone="soft">
            {h.kind === "not_found" ? "Nobody finds the bag" : `Since ${w.time(h.since, work.timeZone)}`}
          </T>
          <T
            k="hero"
            w={byOs(700, 600)}
            maxFontSizeMultiplier={1.1}
            style={{ fontSize: size, lineHeight: size * 1.02, letterSpacing: -size * 0.04 }}
          >
            {name}
          </T>
          <T
            w={600}
            style={{ fontSize: 20, lineHeight: 26, paddingTop: 8, maxWidth: isUpright ? "60%" : "100%" }}
          >
            {isDoor ? "At your door, and it is closed." : saysWhat(h)}
          </T>
          {isDoor ? null : <T tone="soft">{whereFor(h)}</T>}
          <View style={{ flexGrow: 1, minHeight: 12 }} />
          <Wrong>{wrong}</Wrong>
          <Button
            kind="dark"
            large
            narrow={isUpright}
            busy={busy}
            onPress={() => (isDoor ? answer(h, "opens_soon") : void give(h, false))}
          >
            {isDoor
              ? `We open in ${OPENS_IN_MINUTES} minutes`
              : h.kind === "not_found"
                ? "Look for it"
                : "Hand over"}
          </Button>
        </ScrollView>
        {isUpright && !isFirst ? null : <ClockLine ground={field.field} />}
      </View>
    </On>
  );
}

/** Whoever weighs or packs goes on with it, and still knows that somebody waits. */
function Line({ who: h, more }: { readonly who: Waiting; readonly more: number }) {
  const insets = useSafeAreaInsets();
  const isPhone = useShape() === "phone";
  // Beside a button there would be no room for a name in very large letters.
  const isStacked = useLook().large && isPhone;
  const go = useGo();
  const field = useFieldOf(h);
  const { answer } = useAnswer();
  const isDoor = h.kind === "door";
  // It goes on being true for a while, also when nobody has tapped.
  useNow(30_000);
  const title = `${isDoor ? w.firstName(h.name) : h.name} ${
    isDoor
      ? "stands at your door"
      : h.kind === "not_found"
        ? "is here, and nobody finds the bag"
        : "is at the counter"
  }${more > 0 ? `, and ${more} more` : ""}`;
  const button = (
    <Button
      kind="dark"
      narrow={!isStacked}
      small={isPhone}
      onPress={() => answer(h, isDoor ? "opens_soon" : "one_minute")}
    >
      {isDoor
        ? isPhone
          ? `In ${OPENS_IN_MINUTES} min`
          : `We open in ${OPENS_IN_MINUTES} minutes`
        : "One minute"}
    </Button>
  );
  return (
    <View
      pointerEvents="box-none"
      style={{ position: "absolute", left: isPhone ? 10 : 14, right: isPhone ? 10 : 14, top: insets.top + 6 }}
    >
      <On field={field}>
        <View
          role="alert"
          style={{
            borderRadius: isStacked ? 28 : 34,
            backgroundColor: field.field,
            paddingVertical: 6,
            paddingLeft: 18,
            paddingRight: 8,
            minHeight: 62,
            boxShadow: "0px 8px 28px rgba(0,0,0,0.26)",
          }}
        >
          <Box row gap={10}>
            <Press
              onPress={() => {
                close(h);
                go(isDoor ? paths.today : theirPage(h));
              }}
              style={{ flex: 1, flexDirection: "row", alignItems: "center", gap: 14, minHeight: 50 }}
            >
              <Icon name={h.kind === "not_found" ? "search" : "pin"} size={24} stroke={2.2} />
              <Box flex>
                <T
                  w={700}
                  lines={isStacked ? 3 : isPhone ? 2 : 1}
                  style={{ fontSize: isPhone ? 16 : 19, lineHeight: isPhone ? 20 : 24 }}
                >
                  {title}
                </T>
                {isPhone || isDoor ? null : (
                  <T k="small" tone="soft" lines={1}>
                    {`${saysWhat(h)}. ${whereFor(h)}`}
                  </T>
                )}
              </Box>
            </Press>
            {isStacked ? null : button}
            <Press
              label="Close this line"
              round={24}
              onPress={() => close(h)}
              style={{ width: 44, height: 48, alignItems: "center", justifyContent: "center" }}
            >
              <Icon name="close" size={20} stroke={2.4} />
            </Press>
          </Box>
          {isStacked ? <Box style={{ padding: 6, paddingRight: 16 }}>{button}</Box> : null}
        </View>
      </On>
    </View>
  );
}
