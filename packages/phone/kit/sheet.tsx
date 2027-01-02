import { useState } from "react";
import { KeyboardAvoidingView, Platform, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { OnSheet, useLook } from "../look/look";
import { byOs, isIphone } from "../look/os";
import { isAndroidTablet } from "../look/tablet";
import { useKeyboardIsUp } from "../platform/keyboard";
import { Box } from "./box";
import { useBack } from "./go";
import { SheetOver } from "./sheet-over";
import { type SheetProps, SheetTop, useIsTall } from "./sheet-parts";

const SIDE = byOs(20, 24);

/** The name of the sheet and the room above the highest one. */
const ABOVE = 130;
/** An iPad never makes the window of a sheet higher than this, and what does not fit it cuts off without a word: the buttons. */
const ON_IPAD = { most: 600, part: 0.72, name: 62 };

/**
 * What lies over a page: the sheet of the phone (`sheets` in app/_layout.tsx opens it). It is as high as what stands in it. If that is
 * more than a small phone has, or the writing is large, it moves, and the buttons stay.
 */
function SheetOfPhone({ title, children, footer, onClose, gap = 18 }: SheetProps) {
  const { c, height, wide } = useLook();
  const tall = useIsTall();
  const [footerHeight, setFooterHeight] = useState(0);
  const insets = useSafeAreaInsets();
  const back = useBack();
  const isTyping = useKeyboardIsUp();
  const below = Math.max(insets.bottom, 12) + 8;
  const room =
    isIphone && wide
      ? Math.min(ON_IPAD.most, height * ON_IPAD.part) - ON_IPAD.name - footerHeight
      : height - ABOVE - footerHeight;
  const inside = (
    <Box gap={gap} pt={6} px={SIDE} pb={footer ? 12 : below}>
      <OnSheet>{children}</OnSheet>
    </Box>
  );
  const end = footer ? (
    <Box
      gap={8}
      px={SIDE}
      pt={10}
      pb={below}
      onLayout={(e) => setFooterHeight(Math.round(e.nativeEvent.layout.height))}
    >
      {footer}
    </Box>
  ) : null;
  // A tall sheet of an iPhone keeps its height, and the keyboard lies over its lower half. There the buttons come right after the words
  // while somebody types. What moves was measured with the buttons below it, so it gets as much room again at its end.
  const comesAfter = tall && isIphone && isTyping;
  const look = [{ backgroundColor: c.sheet }, tall ? { flex: 1 } : null];
  const all = (
    <>
      <SheetTop title={title} onClose={onClose ?? back} handle={!isIphone} />
      <ScrollView
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode={isIphone ? "interactive" : "on-drag"}
        automaticallyAdjustKeyboardInsets
        nestedScrollEnabled
        alwaysBounceVertical={tall}
        style={tall ? null : { flexGrow: 0, maxHeight: room }}
        contentContainerStyle={tall ? { flexGrow: 1, paddingBottom: comesAfter ? footerHeight : 0 } : null}
      >
        {inside}
        {comesAfter ? end : null}
      </ScrollView>
      {comesAfter ? null : end}
    </>
  );
  // `collapsable`: everything stays inside of this one. Otherwise an iPhone would find what moves right in its sheet, put it at the very top and
  // over the name.
  //
  // Both phones move their low sheets out of the way of the keyboard. A tall one has no room to go up. On Android it gets shorter: the clock
  // above it is not a part of it.
  return tall && Platform.OS === "android" ? (
    <KeyboardAvoidingView
      collapsable={false}
      behavior="padding"
      keyboardVerticalOffset={insets.top}
      style={look}
    >
      {all}
    </KeyboardAvoidingView>
  ) : (
    <View collapsable={false} style={look}>
      {all}
    </View>
  );
}

export const Sheet = isAndroidTablet ? SheetOver : SheetOfPhone;
