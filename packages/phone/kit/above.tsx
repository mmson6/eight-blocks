import type { ReactNode } from "react";
import { Platform } from "react-native";
import { FullWindowOverlay } from "react-native-screens";

/** Lies above everything, also above a sheet: that one stands in a window of its own on an iPhone. */
export const AboveAll = ({
  children,
  isModal = false,
}: {
  readonly children: ReactNode;
  /** A screen reader stays in it until somebody has answered. */
  readonly isModal?: boolean;
}): ReactNode =>
  Platform.OS === "ios" ? (
    <FullWindowOverlay unstable_accessibilityContainerViewIsModal={isModal}>{children}</FullWindowOverlay>
  ) : (
    children
  );
