import type { CoffeeLook } from "@eightblocks/contracts";
import { useEffect, useState } from "react";
import { AccessibilityInfo, Animated, Platform, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { FullWindowOverlay } from "react-native-screens";
import { useLook } from "../look/look";
import { isIphone } from "../look/os";
import { Glass } from "../platform/glass";
import { Box } from "./box";
import { Thumb } from "./coffee";
import { Press } from "./press";
import { T } from "./text";

interface Said {
  readonly text: string;
  readonly look?: CoffeeLook | undefined;
  /** "Undo" */
  readonly action?: { readonly name: string; readonly run: () => void } | undefined;
}

const LONG_MS = 3200;
const WITH_ACTION_MS = 6000;

let tell: ((said: Said) => void) | null = null;
/** A short word that something happened. It goes by itself. */
export const say = (said: Said | string): void => tell?.(typeof said === "string" ? { text: said } : said);

/** Stands once above everything: at the top on an iPhone, at the bottom on Android, as people know it from their phone. */
export function SayHost() {
  const { c } = useLook();
  const insets = useSafeAreaInsets();
  const [said, setSaid] = useState<Said | null>(null);
  const [value] = useState(() => new Animated.Value(0));

  useEffect(() => {
    tell = (next) => {
      setSaid(next);
      if (Platform.OS !== "web") AccessibilityInfo.announceForAccessibility(next.text);
    };
    return () => {
      tell = null;
    };
  }, []);
  useEffect(() => {
    if (!said) return;
    const move = (to: number) =>
      Animated.timing(value, { toValue: to, duration: 180, useNativeDriver: true });
    move(1).start();
    const end = setTimeout(() => move(0).start(() => setSaid(null)), said.action ? WITH_ACTION_MS : LONG_MS);
    return () => clearTimeout(end);
  }, [said, value]);

  if (!said) return null;
  const inside = (
    <>
      {said.look ? <Thumb look={said.look} size={36} circle /> : null}
      <T k="small" w={600} style={{ flexShrink: 1 }} {...(isIphone ? {} : { color: c.page })}>
        {said.text}
      </T>
      {said.action ? (
        <Press
          onPress={() => {
            said.action?.run();
            setSaid(null);
          }}
          style={{ minHeight: 44, justifyContent: "center" }}
        >
          <T k="small" w={600} {...(isIphone ? { tone: "link" as const } : { color: c.paleBlue })}>
            {said.action.name}
          </T>
        </Press>
      ) : null}
    </>
  );
  const row = {
    minHeight: 52,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingLeft: said.look ? 8 : 20,
    paddingRight: 20,
    borderRadius: isIphone ? 26 : 14,
  } as const;
  const host = (
    <View
      pointerEvents="box-none"
      style={{
        position: "absolute",
        left: 16,
        right: 16,
        ...(isIphone ? { top: insets.top + 8 } : { bottom: insets.bottom + 96 }),
        alignItems: "center",
      }}
    >
      <Animated.View
        role="status"
        style={{
          opacity: value,
          transform: [
            { translateY: value.interpolate({ inputRange: [0, 1], outputRange: [isIphone ? -12 : 12, 0] }) },
          ],
          ...(isIphone ? {} : { alignSelf: "stretch" }),
        }}
      >
        {isIphone ? (
          <Glass style={row}>{inside}</Glass>
        ) : (
          <Box style={[row, { backgroundColor: c.ink, justifyContent: "space-between" }]}>{inside}</Box>
        )}
      </Animated.View>
    </View>
  );
  // A sheet of an iPhone lies above the whole app, so this has to lie above it, too.
  return Platform.OS === "ios" ? <FullWindowOverlay>{host}</FullWindowOverlay> : host;
}
