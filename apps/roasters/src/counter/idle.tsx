import { getRoast, type Today, type WorkLine } from "@eightblocks/contracts";
import { isHeld } from "@eightblocks/core/live";
import { useAsk } from "@eightblocks/phone/api/query";
import { Box } from "@eightblocks/phone/kit/box";
import { SignsAbove } from "@eightblocks/phone/kit/signs";
import { T } from "@eightblocks/phone/kit/text";
import { fieldOf } from "@eightblocks/phone/look/colors";
import { useLook } from "@eightblocks/phone/look/look";
import * as w from "@eightblocks/words";
import type { ReactNode } from "react";
import { Pressable, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useNow } from "../kit/clock";
import { Num } from "../kit/parts";
import { useScale, useShape } from "../kit/shape";
import { useUnit } from "../roast/day";
import { phaseOf } from "../roast/plan";
import { serverNow } from "../shop/pulse";
import { useShop } from "../shop/shop";
import { useTablet } from "../shop/tablet";
import { planAfter } from "../taps/after";
import { useDay } from "../today/day";
import { useWork } from "../today/work";
import { type NextThing, nextWeight, nudge, onBlack, QUIET, WHITE } from "./dark";
import { usePageStaysOn } from "./stays-on";
import { wake } from "./touch";

/** Nobody has touched it for two minutes. The first touch only wakes it up (roasters 12.6, 12.18). */
export function Dark() {
  const { next } = usePageStaysOn();
  const tablet = useTablet();
  useNow(10_000);
  if (tablet?.kind !== "tablet") return next ? <NextShown next={next} /> : <ClockShown />;
  const isAtTheRoaster = tablet.place === "roaster" || tablet.place === "all";
  return isAtTheRoaster ? <BesideTheRoaster isOnlyThat={tablet.place === "roaster"} /> : <ClockShown />;
}

/** Black, so that it needs no power and nobody looks at it by accident. */
function Night({ children }: { readonly children: ReactNode }) {
  const insets = useSafeAreaInsets();
  const isPhone = useShape() === "phone";
  const scale = useScale();
  const { x, y } = nudge(Math.floor(serverNow() / 60_000), isPhone ? 14 : 28);
  const side = isPhone ? 20 : 56 * scale;
  return (
    <View
      role="dialog"
      aria-label="The screen is dark"
      accessibilityViewIsModal
      style={{ position: "absolute", top: 0, bottom: 0, left: 0, right: 0, backgroundColor: "#000000" }}
    >
      <SignsAbove white />
      <Pressable
        role="button"
        accessibilityHint="Wakes the screen up"
        onPress={wake}
        style={{
          flex: 1,
          paddingTop: insets.top + (isPhone ? 34 : 40 * scale) + y,
          paddingBottom: Math.max(insets.bottom, 18) + (isPhone ? 40 : 46 * scale) - y,
          paddingLeft: side + x,
          paddingRight: side - x,
          justifyContent: "space-between",
        }}
      >
        {children}
      </Pressable>
    </View>
  );
}

/** "11:40": without the "am", as a clock on a wall. */
const useClock = (): string => {
  const { work } = useShop();
  return w.time(new Date(serverNow()), work.timeZone).replace(/\s?[ap]m$/, "");
};

function Below({ all }: { readonly all: readonly { readonly key: string; readonly shown: ReactNode }[] }) {
  const isPhone = useShape() === "phone";
  const scale = useScale();
  return (
    <Box row at="start" gap={isPhone ? 14 : 30 * scale}>
      {all.map(({ key, shown }) => (
        <Box key={key} gap={isPhone ? 3 : 6} style={{ flex: 1, maxWidth: 330 * scale }}>
          {shown}
        </Box>
      ))}
    </Box>
  );
}

function NextShown({ next }: { readonly next: NextThing }) {
  const { width } = useLook();
  const shape = useShape();
  const isPhone = shape === "phone";
  const scale = useScale();
  const color = onBlack(next.color);
  const clock = useClock();
  const small = isPhone ? 26 : 42 * scale;
  const room = width - (isPhone ? 60 : 160 * scale);
  // As large as the page is wide. Letters are narrower than the numbers of our logo.
  const size = Math.min(
    isPhone ? 190 : 380 * scale,
    room / (next.big.length * 0.58 + (next.unit ? 0.36 : 0)),
  );
  return (
    <Night>
      <Box row at="start" gap={16}>
        <T
          flex
          w={700}
          color={color}
          lines={2}
          maxFontSizeMultiplier={1.2}
          style={{ fontSize: small, lineHeight: small * 1.2 }}
        >
          {next.name}
        </T>
        <Num size={isPhone ? 26 : 44 * scale} color={WHITE}>
          {clock}
        </Num>
      </Box>
      {next.parts ? (
        <Box gap={isPhone ? 14 : 12 * scale}>
          {next.parts.map((p) => (
            <Box key={p.name} row at="end" gap={isPhone ? 12 : 24 * scale}>
              <Num size={isPhone ? 72 : 150 * scale} color={color}>
                {p.amount}
              </Num>
              <T
                w={600}
                color={color}
                style={{
                  fontSize: isPhone ? 20 : 34 * scale,
                  lineHeight: isPhone ? 26 : 44 * scale,
                  paddingBottom: isPhone ? 8 : 18 * scale,
                }}
              >
                {`${next.unit ?? ""} ${p.name}`.trim()}
              </T>
            </Box>
          ))}
        </Box>
      ) : (
        <Box row at="end" gap={isPhone ? 8 : 14 * scale}>
          <Num size={size} color={color}>
            {next.big}
          </Num>
          {next.unit ? (
            <T
              w={600}
              color={color}
              maxFontSizeMultiplier={1}
              style={{ fontSize: size * 0.24, lineHeight: size * 0.3, paddingBottom: size * 0.1 }}
            >
              {next.unit}
            </T>
          ) : null}
        </Box>
      )}
      <Below
        all={next.says.map((s) => ({
          key: `${s.title} ${s.sub}`,
          shown: (
            <>
              <T
                w={600}
                color={WHITE}
                maxFontSizeMultiplier={1.3}
                style={{ fontSize: isPhone ? 17 : 32 * scale, lineHeight: isPhone ? 22 : 40 * scale }}
              >
                {s.title}
              </T>
              <T
                color={QUIET}
                maxFontSizeMultiplier={1.3}
                style={{ fontSize: isPhone ? 13 : 20 * scale, lineHeight: isPhone ? 18 : 26 * scale }}
              >
                {s.sub}
              </T>
            </>
          ),
        }))}
      />
    </Night>
  );
}

/** While a roast is running the next weight stays there. Before and after it, the clock. */
function BesideTheRoaster({ isOnlyThat }: { readonly isOnlyThat: boolean }) {
  const { shop, work } = useShop();
  const { day, taps } = useWork();
  const [unit] = useUnit();
  const isRoastDay = day.data?.roast?.on === work.today;
  const { data } = useAsk(
    getRoast,
    { params: { shop, on: work.today } },
    { keep: true, fresh: 15, when: isRoastDay },
  );
  const plan = data && isRoastDay ? planAfter(data, taps) : null;
  const isRunning = plan?.coffees.some((c) => c.done.length > 0) ?? false;
  const next = plan && phaseOf(plan) === "now" && (isOnlyThat || isRunning) ? nextWeight(plan, unit) : null;
  return next ? <NextShown next={next} /> : <ClockShown />;
}

/** One for each person: the color of their first bag. */
const firstColors = (lines: readonly Pick<WorkLine, "items">[]): readonly string[] =>
  lines.map((l) => l.items[0]?.look.color ?? "straw");

interface Count {
  readonly n: number;
  readonly says: string;
  readonly colors: readonly string[];
}
/** What waits, for whoever walks by. */
function countsOf(t: Today, shelf: Count, unpacked: number, today: string): readonly Count[] {
  const roast = t.roast?.on === today && t.roast.status !== "cancelled" ? t.roast : null;
  const isAhead = roast !== null && roast.status !== "roasted" && roast.bags > 0;
  return [
    shelf,
    {
      n: t.toShip.length,
      says: t.toShip.length === 1 ? "box to send" : "boxes to send",
      colors: firstColors(t.toShip),
    },
    unpacked > 0
      ? { n: unpacked, says: unpacked === 1 ? "bag to pack" : "bags to pack", colors: [] }
      : isAhead
        ? { n: roast.bags, says: `${roast.bags === 1 ? "bag" : "bags"} for today’s roast`, colors: [] }
        : {
            n: t.next?.bags ?? 0,
            says: `${t.next?.bags === 1 ? "bag" : "bags"} for ${t.next ? w.roastOf(t.next.on, today) : "the next roast"}`,
            colors: [],
          },
  ].filter((c) => c.n > 0);
}

function ClockShown() {
  const { work } = useShop();
  const { day, shown } = useDay();
  const { width } = useLook();
  const isPhone = useShape() === "phone";
  const scale = useScale();
  const clock = useClock();
  const shelf = (shown?.shelf ?? []).filter((l) => !isHeld(l.state));
  const unpacked = shown?.stage.is === "pack" ? shown.stage.left : 0;
  const counts = day.data
    ? countsOf(
        day.data,
        {
          n: shelf.length,
          says: shelf.length === 1 ? "pickup on the shelf" : "pickups on the shelf",
          colors: firstColors(shelf),
        },
        unpacked,
        work.today,
      )
    : [];
  const size = Math.min(isPhone ? 120 : 230 * scale, (width * 0.8) / (clock.length * 0.56));
  return (
    <Night>
      <Num size={size} color={WHITE}>
        {clock}
      </Num>
      <Below
        all={counts.map((c) => ({
          key: c.says,
          shown: (
            <>
              <Num size={isPhone ? 40 : 80 * scale} color={WHITE}>
                {String(c.n)}
              </Num>
              <T
                color={QUIET}
                maxFontSizeMultiplier={1.3}
                style={{ fontSize: isPhone ? 13 : 20 * scale, lineHeight: isPhone ? 18 : 26 * scale }}
              >
                {c.says}
              </T>
              <Box row gap={5} wrap pt={6}>
                {c.colors.slice(0, 8).map((color, i) => (
                  <View
                    // biome-ignore lint/suspicious/noArrayIndexKey: two bags can have the same color
                    key={`${color} ${i}`}
                    style={{
                      width: isPhone ? 16 : 32 * scale,
                      height: isPhone ? 5 : 11 * scale,
                      borderRadius: 6,
                      backgroundColor: fieldOf(color).field,
                    }}
                  />
                ))}
              </Box>
            </>
          ),
        }))}
      />
    </Night>
  );
}
