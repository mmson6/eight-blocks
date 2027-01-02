import { Box } from "@eightblocks/phone/kit/box";
import { Button } from "@eightblocks/phone/kit/button";
import { Icon, type IconName } from "@eightblocks/phone/kit/icon";
import { Press } from "@eightblocks/phone/kit/press";
import { T, useField } from "@eightblocks/phone/kit/text";
import { fieldOf, paleOn } from "@eightblocks/phone/look/colors";
import { useLook } from "@eightblocks/phone/look/look";
import { byOs } from "@eightblocks/phone/look/os";
import * as w from "@eightblocks/words";
import type { ReactNode } from "react";
import { View } from "react-native";
import { FromKeyboard } from "./from-keyboard";

// The small parts of which the pages of this app are made (docs/DESIGN.md, "The app for roasteries").

/** A number that is read from two steps away, in the letters of our logo. */
export function Num({
  children,
  size,
  color,
  w = 400,
}: {
  readonly children: string;
  readonly size: number;
  readonly color?: string | undefined;
  readonly w?: 400 | 500;
}) {
  return (
    <T
      k="dateLarge"
      w={w}
      color={color}
      lines={1}
      maxFontSizeMultiplier={1.1}
      // The last letter stands closer to the edge than it is wide, and a phone cuts what is over the edge.
      style={{
        fontSize: size,
        lineHeight: Math.round(size * 1.02),
        flexShrink: 0,
        // A point between two numbers needs its own room, and so does a comma.
        letterSpacing: -size * (/[.,]/.test(children) ? 0.018 : 0.045),
        paddingRight: size * 0.04,
      }}
    >
      {children}
    </T>
  );
}
/** So wide is a number, for each point of its size: a digit, and a point or a comma. */
const wideOf = (n: string): number => [...n].reduce((sum, x) => sum + (/\d/.test(x) ? 0.64 : 0.3), 0.04);

/** It stands beside a number that is large already. */
const LARGEST_UNIT = 1.4;
/** "32.2 lb green": a number, and what it counts at its foot. `room`: so wide may both be. A long number gets smaller, and is never cut. */
export function Amount({
  n,
  unit,
  size: most,
  color,
  unitSize = 20,
  room,
}: {
  readonly n: string;
  readonly unit: string;
  readonly size: number;
  readonly color?: string | undefined;
  readonly unitSize?: number;
  readonly room?: number;
}) {
  const larger = Math.min(useLook().text, LARGEST_UNIT);
  const size = room ? Math.min(most, (room - 8 - unit.length * unitSize * larger * 0.56) / wideOf(n)) : most;
  return (
    <Box row wrap at="end" gap={8} style={{ rowGap: 0 }}>
      <Num size={size} color={color}>
        {n}
      </Num>
      <T
        w={500}
        color={color}
        maxFontSizeMultiplier={LARGEST_UNIT}
        style={{ fontSize: unitSize, lineHeight: unitSize * 1.3, paddingBottom: size * 0.1 }}
      >
        {unit}
      </T>
    </Box>
  );
}

export type Shade = "gray" | "blue" | "amber" | "red" | "green" | "ink";
/** The ground of a small thing, and what is written on it. On the color of a coffee everything small is a little lighter than its ground. */
export function useShade(shade: Shade): readonly [ground: string, ink: string] {
  const { c } = useLook();
  const field = useField();
  if (field) return [paleOn(field), field.ink];
  const all: Readonly<Record<Shade, readonly [string, string]>> = {
    gray: [c.fill, c.ink],
    blue: [c.paleBlue, c.onPaleBlue],
    amber: [c.amber, c.onAmber],
    red: [c.paleDanger, c.onPaleDanger],
    green: [c.paleGreen, c.onPaleGreen],
    ink: [c.ink, c.page],
  };
  return all[shade];
}

/** "Here now", "Last day Fri": one word about somebody, beside the name. */
export function Badge({
  children,
  icon,
  shade = "blue",
  isBeside = false,
}: {
  readonly children: string;
  readonly icon?: IconName | undefined;
  readonly shade?: Shade;
  /** Beside a name or a number, and not in a line of its own. */
  readonly isBeside?: boolean;
}) {
  const [ground, ink] = useShade(shade);
  return (
    <Box
      row
      gap={5}
      px={10}
      bg={ground}
      round={13}
      style={{ minHeight: 26, ...(isBeside ? {} : { alignSelf: "flex-start" }) }}
    >
      {icon ? <Icon name={icon} size={14} color={ink} stroke={2.2} /> : null}
      <T k="tiny" w={600} color={ink} maxFontSizeMultiplier={1.5}>
        {children}
      </T>
    </Box>
  );
}

/** The sign at the front of a row. */
export function Tile({
  icon,
  shade = "gray",
  size = 34,
}: {
  readonly icon: IconName;
  readonly shade?: Shade;
  readonly size?: number;
}) {
  const [ground, ink] = useShade(shade);
  return (
    <Box w={size} h={size} round={byOs(size * 0.3, size / 2)} bg={ground} at="center" spread="center">
      <Icon name={icon} size={size * 0.59} color={ink} />
    </Box>
  );
}

/** The color of a coffee as a short line: what stands on the edge of its sticker. */
export function Swatch({
  color,
  w = 8,
  h = 26,
}: {
  readonly color: string;
  readonly w?: number;
  readonly h?: number;
}) {
  return <View style={{ width: w, height: h, borderRadius: w / 2, backgroundColor: fieldOf(color).field }} />;
}
export const Dot = ({ color, size = 10 }: { readonly color: string; readonly size?: number }) => (
  <View style={{ width: size, height: size, borderRadius: size, backgroundColor: color }} />
);

/** Done, or not yet. */
export function Tick({ on, size = 32 }: { readonly on: boolean; readonly size?: number }) {
  const { c } = useLook();
  return (
    <Box
      w={size}
      h={size}
      round={size}
      at="center"
      spread="center"
      style={on ? { backgroundColor: c.blue } : { borderWidth: 2.5, borderColor: c.ring }}
    >
      {on ? <Icon name="check" size={Math.max(18, size * 0.56)} color={c.onBlue} stroke={2.6} /> : null}
    </Box>
  );
}
/** The same for one of several, of which only one is chosen. */
export function Choice({ on }: { readonly on: boolean }) {
  const { c } = useLook();
  return (
    <Box
      w={26}
      h={26}
      round={13}
      style={on ? { borderWidth: 8, borderColor: c.blue } : { borderWidth: 2.5, borderColor: c.ring }}
    />
  );
}

export type BatchState = "waits" | "in" | "done";
/** One ring for each batch: a tick when it is weighed out, a flame while it is in the roaster. */
export function Batches({ all, size = 26 }: { readonly all: readonly BatchState[]; readonly size?: number }) {
  const { c } = useLook();
  const field = useField();
  const [ink, paper] = field ? [field.ink, field.field] : [c.ink, c.card];
  const done = all.filter((b) => b === "done").length;
  const inside = all.filter((b) => b === "in").length;
  return (
    <Box
      row
      gap={6}
      wrap
      accessible
      accessibilityLabel={`${done} of ${w.count(all.length, "batch", "batches")} roasted${inside ? `, ${inside} in the roaster` : ""}`}
    >
      {[...all.entries()].map(([at, state]) => (
        <Box
          key={at}
          w={size}
          h={size}
          round={size}
          at="center"
          spread="center"
          style={
            state === "done"
              ? { backgroundColor: ink }
              : { borderWidth: 2.5, borderColor: state === "in" ? ink : field ? field.soft : c.ring }
          }
        >
          {state === "waits" ? null : (
            <Icon
              name={state === "done" ? "check" : "flame"}
              size={size * 0.6}
              color={state === "done" ? paper : ink}
              stroke={state === "done" ? 2.8 : 2.3}
            />
          )}
        </Box>
      ))}
    </Box>
  );
}

/** Parts of a whole beside each other. */
export function PartsBar({
  parts,
  h = 14,
}: {
  readonly parts: readonly { readonly key: string; readonly part: number; readonly color: string }[];
  readonly h?: number;
}) {
  return (
    <Box row gap={3} h={h} at="stretch" round={h / 2} style={{ overflow: "hidden" }} aria-hidden>
      {parts
        .filter((p) => p.part > 0)
        .map((p) => (
          <View key={p.key} style={{ flex: p.part, backgroundColor: p.color }} />
        ))}
    </Box>
  );
}

/** One thing to know, beside a sign. */
export function Hint({
  children,
  icon = "info",
  shade = "blue",
  end,
}: {
  readonly children: ReactNode;
  readonly icon?: IconName;
  readonly shade?: Shade;
  readonly end?: ReactNode;
}) {
  const [ground, ink] = useShade(shade);
  const isBelow = useLook().large && end !== undefined;
  return (
    <Box row at={end && !isBelow ? "center" : "start"} gap={12} px={16} py={14} bg={ground} round={20}>
      <Icon name={icon} size={21} color={ink} stroke={2} />
      <Box flex gap={10}>
        <T k="small" color={ink}>
          {children}
        </T>
        {isBelow ? <Box at="start">{end}</Box> : null}
      </Box>
      {end && !isBelow ? <View>{end}</View> : null}
    </Box>
  );
}

const KEYS = ["1", "2", "3", "4", "5", "6", "7", "8", "9", ".", "0", "back"] as const;
/** The keys of a scale: large, and always in the same place. `whole`: no point. */
export function Keys({
  onKey,
  onReturn,
  whole = false,
  h = 70,
  gap = 8,
}: {
  readonly onKey: (key: string) => void;
  /** Return on a keyboard: what the large button below the keys does. */
  readonly onReturn?: (() => void) | undefined;
  readonly whole?: boolean;
  readonly h?: number;
  readonly gap?: number;
}) {
  const { c } = useLook();
  const field = useField();
  const ground = field ? paleOn(field) : c.card;
  return (
    <View style={{ gap }}>
      <FromKeyboard onKey={(key) => (whole && key === "." ? undefined : onKey(key))} onReturn={onReturn} />
      {[0, 3, 6, 9].map((from) => (
        <Box key={from} row gap={gap}>
          {KEYS.slice(from, from + 3).map((key) =>
            whole && key === "." ? (
              <View key={key} style={{ flex: 1 }} />
            ) : (
              <Press
                key={key}
                quick
                feel="card"
                round={byOs(18, 22)}
                label={key === "back" ? "Delete" : key === "." ? "Point" : key}
                onPress={() => onKey(key)}
                style={{
                  flex: 1,
                  height: h,
                  backgroundColor: ground,
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                {key === "back" ? (
                  <Icon name="backArrow" size={28} stroke={2} />
                ) : (
                  <T k="digit" maxFontSizeMultiplier={1.1}>
                    {key}
                  </T>
                )}
              </Press>
            ),
          )}
        </Box>
      ))}
    </View>
  );
}

/** One more, or one less, for a wet hand. */
export function Step({
  sign,
  label,
  onPress,
  size = 56,
  off = false,
}: {
  readonly sign: "plus" | "minus";
  readonly label: string;
  readonly onPress: () => void;
  readonly size?: number;
  readonly off?: boolean;
}) {
  const { c } = useLook();
  return (
    <Press
      quick
      off={off}
      label={label}
      round={size / 2}
      onPress={onPress}
      style={{
        width: size,
        height: size,
        opacity: off ? 0.35 : 1,
        backgroundColor: c.fill,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <Icon name={sign} size={size * 0.43} stroke={2.4} />
    </Press>
  );
}

/** At the end of a long list, while there is more of it. */
export const More = ({ onPress, busy }: { readonly onPress: (() => void) | null; readonly busy: boolean }) =>
  onPress ? (
    <Button kind="soft" small onPress={onPress} busy={busy}>
      Show more
    </Button>
  ) : null;
