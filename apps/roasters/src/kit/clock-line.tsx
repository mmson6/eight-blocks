import { contrastOf } from "@eightblocks/phone/look/colors";
import { useLook } from "@eightblocks/phone/look/look";
import { View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

/** As much as a sign needs to be seen (WCAG 1.4.11). */
const SEEN = 3;

/**
 * The clock and the battery of a tablet have one color, from one edge to the other. Where a part of the page is so dark by day, or so light at
 * night, that nobody could read them on it, the page keeps this line for them. Stands last in a part that begins at the top.
 */
export function ClockLine({ ground }: { readonly ground: string }) {
  const { c, dark } = useLook();
  const { top } = useSafeAreaInsets();
  if (top === 0 || contrastOf(ground, dark ? "#FFFFFF" : "#000000") >= SEEN) return null;
  return (
    <View
      pointerEvents="none"
      style={{ position: "absolute", top: 0, left: 0, right: 0, height: top, backgroundColor: c.page }}
    />
  );
}
