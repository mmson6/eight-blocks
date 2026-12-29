import type { ReactNode } from "react";
import { SafeAreaInsetsContext, SafeAreaProvider } from "react-native-safe-area-context";
import { byOs, fromAddress } from "../look/os";

/** A browser keeps nothing for itself. For a picture beside a drawing it behaves like a phone: `?phone=1`. */
const isLikePhone = fromAddress("phone") === "1";
/** A tablet has less at its edges than a phone. */
const isTablet = Math.min(window.innerWidth, window.innerHeight) >= 700;
const insets = {
  top: isLikePhone ? (isTablet ? 24 : byOs(54, 44)) : 0,
  bottom: isLikePhone ? (isTablet ? 20 : byOs(34, 24)) : 0,
  left: 0,
  right: 0,
};

export const Insets = ({ children }: { readonly children: ReactNode }) => (
  <SafeAreaProvider>
    <SafeAreaInsetsContext.Provider value={insets}>{children}</SafeAreaInsetsContext.Provider>
  </SafeAreaProvider>
);
