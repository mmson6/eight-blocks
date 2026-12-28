import { createContext, use, useCallback, useRef } from "react";
import { type LayoutChangeEvent, type ScrollViewInstance, TextInput, type ViewInstance } from "react-native";
import { isBrowser } from "../look/os";

/** So much air stands around what somebody types into. */
const AIR = 16;

const InSight = createContext<(() => void) | null>(null);
export const KeepInSight = InSight.Provider;
/** A field calls it when somebody begins to type into it. */
export const useInSight = (): (() => void) | null => use(InSight);

/**
 * A keyboard takes half of a page. The page gets shorter by it, and this moves what stands on it, so that the field is above the keyboard,
 * above the buttons at the bottom (`below`), and not under the bar (`above`). No phone does that by itself when there are such buttons.
 */
export function useKeepInSight({ above, below }: { readonly above: number; readonly below: number }) {
  const scroll = useRef<ScrollViewInstance>(null);
  const page = useRef<ViewInstance>(null);
  const seen = useRef({ from: 0, height: 0 });
  const bring = useCallback(() => {
    // A browser does it by itself.
    if (isBrowser || !page.current) return;
    const field = TextInput.State.currentlyFocusedInput();
    if (!field) return;
    field.measureLayout(page.current, (_left, top, _width, height) => {
      const { from, height: high } = seen.current;
      const room = high - below - AIR;
      const isTooLow = top + height > from + room;
      const isTooHigh = top < from + above + AIR;
      // A letter that is longer than the page shows its beginning.
      const to =
        isTooLow && height < room - above - AIR
          ? top + height - room
          : isTooLow || isTooHigh
            ? top - above - AIR
            : null;
      if (to !== null) scroll.current?.scrollTo({ y: Math.max(0, to), animated: true });
    });
  }, [above, below]);
  /** The page got shorter: the keyboard is there. */
  const onLayout = (e: LayoutChangeEvent) => {
    const { height } = e.nativeEvent.layout;
    const isShorter = height < seen.current.height;
    seen.current.height = height;
    if (isShorter) bring();
  };
  const onMove = (from: number) => {
    seen.current.from = from;
  };
  return { scroll, page, bring, onLayout, onMove };
}
