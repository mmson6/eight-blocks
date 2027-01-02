import { KeyboardAvoidingView, Platform, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { OnSheet, useLook } from "../look/look";
import { byOs, isBrowser, isIphone } from "../look/os";
import { Box } from "./box";
import { useBack } from "./go";
import { Press } from "./press";
import { type SheetProps, SheetTop, useIsTall } from "./sheet-parts";

const SIDE = byOs(20, 24);
/** As wide as the sheet that an iPad draws itself. */
const WIDTH = 560;

/** As high as a page of paper. A sheet that fills a tablet from top to bottom looks like a page. */
const TALL = 720;

/**
 * A sheet that we draw over the page: in a browser, which has none, and on a tablet with Android, which would draw one from its left edge to its
 * right one. On anything wide it is a card in the middle, as on an iPad.
 */
export function SheetOver({ title, children, footer, onClose, gap = 18 }: SheetProps) {
  const { c, height, wide } = useLook();
  const tall = useIsTall();
  const insets = useSafeAreaInsets();
  const back = useBack();
  const edge = isIphone ? 8 : 0;
  const most = Math.min(height - Math.max(66, insets.top + 24) - edge, wide ? TALL : height);
  const [above, below] = wide ? [28, 28] : byOs([38, 46], [28, 0]);
  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === "web" ? undefined : "padding"}
      style={{
        flex: 1,
        justifyContent: wide ? "center" : "flex-end",
        alignItems: wide ? "center" : "stretch",
      }}
    >
      <Press
        label="Close the sheet"
        onPress={onClose ?? back}
        style={{
          position: "absolute",
          inset: 0,
          backgroundColor: byOs("rgba(0,0,0,0.22)", "rgba(0,0,0,0.36)"),
        }}
      >
        {null}
      </Press>
      <View
        role="dialog"
        aria-label={title ?? "Panel"}
        style={{
          margin: edge,
          maxHeight: most,
          // The keyboard takes its part from below, and a tall sheet gives it.
          flexShrink: 1,
          ...(tall ? { height: most } : {}),
          ...(wide ? { width: WIDTH } : {}),
          backgroundColor: c.sheet,
          borderTopLeftRadius: above,
          borderTopRightRadius: above,
          borderBottomLeftRadius: below,
          borderBottomRightRadius: below,
          boxShadow: "0px -10px 50px rgba(0,0,0,0.18)",
          overflow: "hidden",
        }}
      >
        <SheetTop title={title} onClose={onClose ?? back} handle={!wide} />
        <ScrollView
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode={isBrowser ? "none" : "on-drag"}
          style={tall ? null : { flexGrow: 0 }}
          contentContainerStyle={{ flexGrow: 1 }}
        >
          <Box gap={gap} pt={6} px={SIDE} pb={footer || wide ? 20 : Math.max(insets.bottom, 12) + 8}>
            <OnSheet>{children}</OnSheet>
          </Box>
        </ScrollView>
        {footer ? (
          <Box gap={8} px={SIDE} pt={10} pb={isIphone || wide ? 20 : insets.bottom + 12}>
            {footer}
          </Box>
        ) : null}
      </View>
    </KeyboardAvoidingView>
  );
}
