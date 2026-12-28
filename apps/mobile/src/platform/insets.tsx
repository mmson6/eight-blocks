import type { ReactNode } from "react";
import { initialWindowMetrics, SafeAreaProvider } from "react-native-safe-area-context";

/** What the phone keeps for itself at the top and the bottom, known before the first page is drawn. */
export const Insets = ({ children }: { readonly children: ReactNode }) => (
  <SafeAreaProvider initialMetrics={initialWindowMetrics}>{children}</SafeAreaProvider>
);
