import type { ReactNode } from "react";
import { Modal } from "react-native";
import { isIphone } from "../look/os";

interface OwnWindowProps {
  readonly children: ReactNode;
  readonly close: () => void;
  readonly fades?: boolean;
}

/**
 * For what lies over a page until somebody has answered it. On Android it is a window of its own: the back button closes it, and a screen
 * reader stays in it. An iPhone does both with `accessibilityViewIsModal`.
 */
export const OwnWindow = ({ children, close, fades = false }: OwnWindowProps): ReactNode =>
  isIphone ? (
    children
  ) : (
    <Modal
      transparent
      statusBarTranslucent
      navigationBarTranslucent
      animationType={fades ? "fade" : "none"}
      onRequestClose={close}
    >
      {children}
    </Modal>
  );
