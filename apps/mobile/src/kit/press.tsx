import type { Href } from "expo-router";
import { type ReactNode, useRef } from "react";
import { Platform, Pressable, type StyleProp, type ViewStyle } from "react-native";
import { useLook } from "../look/look";
import { isIphone } from "../look/os";
import { useGo } from "./go";

export interface PressProps {
  /** Opens a page. */
  readonly to?: Href | undefined;
  readonly onPress?: (() => void) | undefined;
  readonly onHold?: (() => void) | undefined;
  /** What a screen reader says, where the words on it do not say enough. */
  readonly label?: string | undefined;
  readonly hint?: string | undefined;
  readonly role?: "button" | "link" | "tab" | "radio" | "checkbox" | "switch" | "menuitem" | undefined;
  /** It is the chosen one of several. */
  readonly on?: boolean | undefined;
  readonly off?: boolean | undefined;
  readonly busy?: boolean | undefined;
  /** How it answers the finger. A row gets darker, a card gives way. */
  readonly feel?: "row" | "card" | "plain";
  readonly round?: number;
  readonly style?: StyleProp<ViewStyle>;
  readonly children: ReactNode;
  readonly testID?: string;
  /** Pressed again and again: one more, one more. */
  readonly quick?: boolean;
}

/** A second tap in the same moment is a slip of the finger and never a second order. */
const TWICE_MS = 350;

/** Everything that can be pressed. */
export function Press({
  to,
  onPress,
  onHold,
  label,
  hint,
  role,
  on,
  off = false,
  busy = false,
  feel = "plain",
  round = 0,
  style,
  children,
  testID,
  quick = false,
}: PressProps) {
  const { c } = useLook();
  const go = useGo();
  const last = useRef(0);
  const isChoice = role === "radio" || role === "checkbox" || role === "switch";
  return (
    <Pressable
      accessibilityRole={role ?? (to ? "link" : "button")}
      accessibilityState={{
        disabled: off,
        busy,
        ...(on === undefined ? {} : isChoice ? { checked: on } : { selected: on }),
      }}
      {...(label ? { accessibilityLabel: label } : {})}
      {...(hint ? { accessibilityHint: hint } : {})}
      {...(testID ? { testID } : {})}
      disabled={off || busy}
      onPress={(event) => {
        if (!quick && event.timeStamp - last.current < TWICE_MS) return;
        last.current = event.timeStamp;
        if (onPress) onPress();
        else if (to) go(to);
      }}
      onLongPress={onHold}
      {...(Platform.OS === "android" && feel !== "plain"
        ? { android_ripple: { color: c.fill, foreground: feel === "card" } }
        : {})}
      style={({ pressed }) => [
        round ? { borderRadius: round, ...(Platform.OS === "android" ? { overflow: "hidden" } : {}) } : null,
        style,
        pressed && isIphone
          ? feel === "row"
            ? { backgroundColor: c.fill }
            : feel === "card"
              ? { transform: [{ scale: 0.98 }] }
              : { opacity: 0.6 }
          : null,
      ]}
    >
      {children}
    </Pressable>
  );
}
