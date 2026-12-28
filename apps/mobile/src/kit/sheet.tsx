import { ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useLook } from "../look/look";
import { byOs, isIphone } from "../look/os";
import { Box } from "./box";
import { useBack } from "./go";
import { type SheetProps, SheetTop } from "./sheet-parts";

const SIDE = byOs(20, 24);

/** What lies over a page: the sheet of the phone (`sheets` in app/_layout.tsx opens it). */
export function Sheet({ title, children, tall = false, footer, onClose, gap = 18 }: SheetProps) {
  const { c } = useLook();
  const insets = useSafeAreaInsets();
  const back = useBack();
  const below = Math.max(insets.bottom, 12) + 8;
  const inside = (
    <Box gap={gap} pt={6} px={SIDE} pb={footer ? 12 : below}>
      {children}
    </Box>
  );
  const end = footer ? (
    <Box gap={8} px={SIDE} pt={10} pb={below}>
      {footer}
    </Box>
  ) : null;
  return (
    <View style={[{ backgroundColor: c.sheet }, tall ? { flex: 1 } : null]}>
      <SheetTop title={title} onClose={onClose ?? back} handle={!isIphone} />
      {tall ? (
        <ScrollView
          keyboardShouldPersistTaps="handled"
          automaticallyAdjustKeyboardInsets
          contentContainerStyle={{ flexGrow: 1 }}
        >
          {inside}
        </ScrollView>
      ) : (
        inside
      )}
      {end}
    </View>
  );
}
