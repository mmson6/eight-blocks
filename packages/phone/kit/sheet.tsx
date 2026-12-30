import { useState } from "react";
import { KeyboardAvoidingView, Platform, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { OnSheet, useLook } from "../look/look";
import { byOs, isIphone } from "../look/os";
import { isAndroidTablet } from "../look/tablet";
import { Box } from "./box";
import { useBack } from "./go";
import { SheetOver } from "./sheet-over";
import { type SheetProps, SheetTop } from "./sheet-parts";

const SIDE = byOs(20, 24);

/** The name of the sheet and the room above the highest one. */
const ABOVE = 130;

/**
 * What lies over a page: the sheet of the phone (`sheets` in app/_layout.tsx opens it). It is as high as what stands in it. If that is
 * more than a small phone has, or the writing is large, it moves, and the buttons stay.
 */
function SheetOfPhone({ title, children, tall = false, footer, onClose, gap = 18 }: SheetProps) {
  const { c, height } = useLook();
  const [footerHeight, setFooterHeight] = useState(0);
  const insets = useSafeAreaInsets();
  const back = useBack();
  const below = Math.max(insets.bottom, 12) + 8;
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
        style={tall ? null : { flexGrow: 0, maxHeight: height - ABOVE - footerHeight }}
        contentContainerStyle={tall ? { flexGrow: 1 } : null}
      >
        {inside}
      </ScrollView>
      {end}
    </>
  );
  // `collapsable`: everything stays inside of this one. Otherwise an iPhone would find what moves right in its sheet, put it at the very top and
  // over the name.
  //
  // An iPhone moves its sheets out of the way of the keyboard, and Android the low ones. A tall one has no room to go up, so there it gets
  // shorter: the clock above it is not a part of it.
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
