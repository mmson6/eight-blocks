import { Box } from "@eightblocks/phone/kit/box";
import { Press } from "@eightblocks/phone/kit/press";
import { CARD_ROUND } from "@eightblocks/phone/kit/rows";
import { T } from "@eightblocks/phone/kit/text";
import { useLook } from "@eightblocks/phone/look/look";
import * as w from "@eightblocks/words";
import type { Href } from "expo-router";
import type { ReactNode } from "react";
import { View } from "react-native";
import { Num } from "../kit/parts";
import { useShape } from "../kit/shape";

// The parts of the pages about numbers (roasters 6). A chart here says one thing, and the same thing stands in words beside it.

/** The color of each place, the same on every page. */
export const PLACE_COLORS = {
  counter: "#7B8894",
  website: "#C4623A",
  wholesale: "#B5871F",
  eightblocks: "#2F6FB5",
} as const;
/** Of what goes out. What nobody has to look at is gray. */
export const COST_COLORS: Readonly<Record<string, string>> = {
  green: "#9C5834",
  rent: "#7B8894",
  wages: "#4F6F9A",
  bags_labels: "#B5871F",
  power_gas: "#A83E57",
};
export const REST = "#A9A69F";

export interface Bar {
  readonly key: string;
  readonly value: number;
  readonly name?: string;
  readonly isNow?: boolean;
  readonly isBad?: boolean;
}
/** So wide may the name under a bar be when only some bars have one. */
const NAME_WIDTH = 84;
/**
 * Bars beside each other. `says` is what they show, in a sentence: whoever does not see them hears that. `floor`: a line which none of them
 * should be below. When only some bars have a name, it begins under its bar and goes on under the next ones.
 */
export function Bars({
  bars,
  height,
  says,
  gap,
  floor,
}: {
  readonly bars: readonly Bar[];
  readonly height: number;
  readonly says: string;
  readonly gap?: number;
  readonly floor?: number;
}) {
  const { c } = useLook();
  const most = Math.max(1, floor ?? 0, ...bars.map((b) => b.value));
  const between = gap ?? (bars.length > 9 ? 4 : 8);
  const named = bars.filter((b) => b.name).length;
  return (
    <View accessible role="img" aria-label={says} style={{ gap: 6 }}>
      <View style={{ height }}>
        <Box row at="end" gap={between} style={{ height }}>
          {bars.map((b) => (
            <View
              key={b.key}
              style={{
                flex: 1,
                height: Math.max(3, (Math.max(0, b.value) / most) * height),
                borderRadius: Math.min(8, height * 0.08),
                backgroundColor: b.isBad ? c.danger : b.isNow ? c.blue : c.faint,
              }}
            />
          ))}
        </Box>
        {floor !== undefined ? (
          <View
            style={{
              position: "absolute",
              left: 0,
              right: 0,
              bottom: (floor / most) * height,
              borderTopWidth: 2,
              borderStyle: "dashed",
              borderColor: c.danger,
            }}
          />
        ) : null}
      </View>
      {named > 0 && named < bars.length ? (
        <View style={{ height: 18 }}>
          {bars.map((b, i) =>
            b.name ? (
              <View
                key={b.key}
                style={{
                  position: "absolute",
                  width: NAME_WIDTH,
                  ...(i > bars.length * 0.7
                    ? {
                        right: `${(100 * (bars.length - 1 - i)) / bars.length}%`,
                        alignItems: "flex-end" as const,
                      }
                    : { left: `${(100 * i) / bars.length}%`, alignItems: "flex-start" as const }),
                }}
              >
                <T k="tiny" tone="soft" lines={1} maxFontSizeMultiplier={1.1}>
                  {b.name}
                </T>
              </View>
            ) : null,
          )}
        </View>
      ) : named > 0 ? (
        <Box row gap={between}>
          {bars.map((b) => (
            <View key={b.key} style={{ flex: 1 }}>
              <T k="tiny" tone="soft" center lines={1} maxFontSizeMultiplier={1.1}>
                {b.name ?? ""}
              </T>
            </View>
          ))}
        </Box>
      ) : null}
    </View>
  );
}

/** A card with one number, that opens the page behind it. */
export function NumberCard({
  title,
  n,
  sub,
  to,
  children,
  size,
}: {
  readonly title: string;
  readonly n: string;
  readonly sub?: string | undefined;
  readonly to: Href;
  readonly children?: ReactNode;
  readonly size?: number;
}) {
  const { c } = useLook();
  const isPhone = useShape() === "phone";
  return (
    <Press
      to={to}
      feel="card"
      round={CARD_ROUND}
      style={{ flex: 1, backgroundColor: c.card, padding: isPhone ? 16 : 20, gap: 8 }}
    >
      <Box gap={2}>
        <T k="small" tone="soft">
          {title}
        </T>
        <Num size={size ?? (isPhone ? 34 : 46)}>{n}</Num>
      </Box>
      {children}
      {sub ? (
        <T k="small" tone="soft">
          {sub}
        </T>
      ) : null}
    </Press>
  );
}

/** "$1,284" in whole dollars. A sum of a week does not need its cents. */
export const whole = (cents: number): string => w.whole(cents);
