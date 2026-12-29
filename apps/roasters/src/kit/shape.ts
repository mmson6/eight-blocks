import { useLook } from "@eightblocks/phone/look/look";
import { isIphone } from "@eightblocks/phone/look/os";
import { useSafeAreaInsets } from "react-native-safe-area-context";

/** phone: one page at a time. wide: a tablet that lies, with a list and what is chosen beside it. upright: a tablet that stands. */
export type Shape = "phone" | "upright" | "wide";

const TABLET = 700;
const LIES = 900;
/** By the room that there is, and not by the device: half a tablet beside the cash register is a phone. */
export const shapeOf = (width: number, height: number): Shape =>
  width < TABLET || height < 480 ? "phone" : width >= LIES && width > height ? "wide" : "upright";

export function useShape(): Shape {
  const { width, height } = useLook();
  return shapeOf(width, height);
}

/** Android puts the tabs at the left of a tablet, where the thumb is. An iPad has them on top. */
export const RAIL = 92;
export const TOP_BAR = 50;

export interface Room {
  readonly top: number;
  readonly left: number;
  readonly bottom: number;
}
/** What the bars of a tablet keep free. They float over the page, so a color goes on below them. */
export function useRoom(): Room {
  const insets = useSafeAreaInsets();
  return {
    top: insets.top + TOP_BAR + 22,
    left: isIphone ? 0 : RAIL,
    bottom: Math.max(insets.bottom, 18),
  };
}

/** 1 on a usual tablet. On a smaller one large things get smaller, and words keep their size. */
export function useScale(): number {
  const { width, height } = useLook();
  const [long, short] = [Math.max(width, height), Math.min(width, height)];
  return Math.max(0.72, Math.min(1, long / 1180, short / 820));
}
