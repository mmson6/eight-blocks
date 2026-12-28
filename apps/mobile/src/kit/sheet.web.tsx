import { ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { OnSheet, useLook } from "../look/look";
import { byOs, isIphone } from "../look/os";
import { Box } from "./box";
import { useBack } from "./go";
import { Press } from "./press";
import { type SheetProps, SheetTop } from "./sheet-parts";

const SIDE = byOs(20, 24);

/** A browser has no sheet, so this draws one over the page. */
export function Sheet({ title, children, tall = false, footer, onClose, gap = 18 }: SheetProps) {
  const { c, height, wide } = useLook();
  const insets = useSafeAreaInsets();
  const back = useBack();
  const edge = isIphone ? 8 : 0;
  return (
    <View style={{ flex: 1, justifyContent: "flex-end", alignItems: wide ? "center" : "stretch" }}>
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
          maxHeight: height - 66 - edge,
          ...(tall ? { height: height - 66 - edge } : {}),
          ...(wide ? { width: 460 } : {}),
          backgroundColor: c.sheet,
          borderTopLeftRadius: byOs(38, 28),
          borderTopRightRadius: byOs(38, 28),
          borderBottomLeftRadius: byOs(46, 0),
          borderBottomRightRadius: byOs(46, 0),
          boxShadow: "0px -10px 50px rgba(0,0,0,0.18)",
          overflow: "hidden",
        }}
      >
        <SheetTop title={title} onClose={onClose ?? back} handle />
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ flexGrow: 1 }}>
          <Box gap={gap} pt={6} px={SIDE} pb={20}>
            <OnSheet>{children}</OnSheet>
          </Box>
        </ScrollView>
        {footer ? (
          <Box gap={8} px={SIDE} pt={10} pb={isIphone ? 20 : insets.bottom + 12}>
            {footer}
          </Box>
        ) : null}
      </View>
    </View>
  );
}
