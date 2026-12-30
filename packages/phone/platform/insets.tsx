import { type ReactNode, useMemo } from "react";
import { Dimensions, Platform, useWindowDimensions } from "react-native";
import {
  initialWindowMetrics,
  SafeAreaInsetsContext,
  SafeAreaProvider,
  useSafeAreaInsets,
} from "react-native-safe-area-context";

/** What the phone keeps for itself at the top and the bottom, known before the first page is drawn. */
export const Insets = ({ children }: { readonly children: ReactNode }) => (
  <SafeAreaProvider initialMetrics={initialWindowMetrics}>
    {HAS_WINDOWS ? <BelowTheSigns>{children}</BelowTheSigns> : children}
  </SafeAreaProvider>
);

const HAS_WINDOWS =
  Platform.OS === "ios" && Platform.isPad && Number.parseInt(String(Platform.Version), 10) >= 26;
const SIGNS = 44;
/** From iPadOS 26 on, a window that does not fill the screen has three buttons in its upper left corner. Whatever we have there begins below. */
function BelowTheSigns({ children }: { readonly children: ReactNode }) {
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const screen = Dimensions.get("screen");
  const isWindow = width < screen.width - 1 || height < screen.height - 1;
  const ours = useMemo(
    () => (isWindow ? { ...insets, top: Math.max(insets.top, SIGNS) } : insets),
    [insets, isWindow],
  );
  return <SafeAreaInsetsContext.Provider value={ours}>{children}</SafeAreaInsetsContext.Provider>;
}
