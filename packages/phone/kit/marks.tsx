import { useEffect, useRef } from "react";
import { Animated, Easing, View } from "react-native";
import Svg, { Circle } from "react-native-svg";
import { useLook } from "../look/look";
import { byOs } from "../look/os";
import { Box, type BoxProps } from "./box";
import { T, useField } from "./text";

/** How far an order is, or a brew. */
export function Ring({
  part,
  size = 30,
  width = 4,
  color,
}: {
  readonly part: number;
  readonly size?: number;
  readonly width?: number;
  readonly color?: string;
}) {
  const { c } = useLook();
  const field = useField();
  const r = (size - width) / 2;
  const around = 2 * Math.PI * r;
  const ink = color ?? field?.ink ?? c.blue;
  // Nothing of it yet is a dot: the round end of a line without a length.
  const done = Math.max(0.01, around * Math.min(1, part));
  return (
    <Svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden>
      <Circle
        cx={size / 2}
        cy={size / 2}
        r={r}
        stroke={ink}
        strokeOpacity={0.2}
        strokeWidth={width}
        fill="none"
      />
      <Circle
        cx={size / 2}
        cy={size / 2}
        r={r}
        stroke={ink}
        strokeWidth={width}
        strokeLinecap="round"
        strokeDasharray={`${done} ${around}`}
        transform={`rotate(-90 ${size / 2} ${size / 2})`}
        fill="none"
      />
    </Svg>
  );
}

/** A coffee rests, is at its best, and fades. Where it stands today is the dot. */
export function BestBar({
  rest,
  best,
  fade,
  at,
  words = false,
  thick = false,
}: {
  /** Days. */
  readonly rest: number;
  readonly best: number;
  readonly fade: number;
  readonly at: number;
  readonly words?: boolean;
  /** On the shelf, where the bar is what the card is about. */
  readonly thick?: boolean;
}) {
  const { c } = useLook();
  const field = useField();
  const [high, dot] = thick ? [10, 18] : [6, 16];
  const ink = field?.ink ?? c.blue;
  const quiet = field ? `${field.ink}` : c.fill;
  const total = rest + best + fade;
  const part = Math.min(1, Math.max(0, at / total));
  const names = ["Rest", "Best", "Fading"] as const;
  /** What the dot says to somebody who does not see it. */
  const stands = names[at < rest ? 0 : at < rest + best ? 1 : 2];
  return (
    <Box
      gap={6}
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={`Day ${Math.max(0, Math.round(at))}, ${stands.toLowerCase()}`}
      accessibilityValue={{ min: 0, max: total, now: Math.min(total, Math.max(0, at)) }}
    >
      <View style={{ height: dot, justifyContent: "center" }}>
        <Box row gap={thick ? 3 : 2} at="stretch" style={{ height: high }}>
          {[rest, best, fade].map((days, i) => (
            <View
              key={names[i]}
              style={{
                flex: Math.max(days, total * 0.06),
                borderRadius: high / 2,
                backgroundColor: i === 1 ? ink : quiet,
                ...(i !== 1 && field ? { opacity: 0.18 } : {}),
              }}
            />
          ))}
        </Box>
        <View
          style={{
            position: "absolute",
            left: `${part * 100}%`,
            marginLeft: -dot / 2,
            width: dot,
            height: dot,
            borderRadius: dot / 2,
            borderWidth: 5,
            borderColor: field?.ink ?? c.ink,
            backgroundColor: field?.field ?? c.card,
          }}
        />
      </View>
      {words ? (
        <Box row gap={thick ? 3 : 2}>
          {[rest, best, fade].map((days, i) => (
            <Box key={names[i]} style={{ flex: Math.max(days, total * 0.06) }}>
              {/* The first part is so short that a larger word would end in "…". */}
              <T k="tiny" tone="soft" lines={1} maxFontSizeMultiplier={1.4}>
                {names[i]}
              </T>
            </Box>
          ))}
        </Box>
      ) : null}
    </Box>
  );
}

/** While something loads: a quiet shape where it will stand. */
export function Shape({ h, w = "100%", round = byOs(26, 22), ...rest }: BoxProps) {
  const { c } = useLook();
  const value = useRef(new Animated.Value(0.5)).current;
  useEffect(() => {
    const step = (to: number) =>
      Animated.timing(value, {
        toValue: to,
        duration: 900,
        easing: Easing.inOut(Easing.quad),
        useNativeDriver: true,
      });
    const loop = Animated.loop(Animated.sequence([step(1), step(0.5)]));
    loop.start();
    return () => loop.stop();
  }, [value]);
  return (
    <Animated.View style={{ opacity: value }} aria-hidden>
      <Box bg={c.fill} round={round} {...(h === undefined ? {} : { h })} w={w} {...rest} />
    </Animated.View>
  );
}

/** Where one is on a short way: 1 of 3. */
export function Steps({ at, of }: { readonly at: number; readonly of: number }) {
  const { c } = useLook();
  return (
    <Box row gap={4} accessibilityRole="progressbar" accessibilityLabel={`Step ${at} of ${of}`}>
      {Array.from({ length: of }, (_, i) => i).map((i) => (
        <View
          key={i}
          style={{ flex: 1, height: 4, borderRadius: 2, backgroundColor: i < at ? c.blue : c.line }}
        />
      ))}
    </Box>
  );
}
