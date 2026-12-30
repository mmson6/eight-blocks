import * as Apple from "expo-apple-authentication";
import { View } from "react-native";
import type { AppleButtonProps } from "./apple-button.types";

/**
 * "Continue with Apple". An iPhone draws it itself, with the sign of Apple and in the words that it wants: whoever looks at apps there turns one
 * down that has a button of its own without them.
 */
export function AppleButton({ onPress, busy, white, height }: AppleButtonProps) {
  return (
    <View pointerEvents={busy ? "none" : "auto"} style={{ alignSelf: "stretch", opacity: busy ? 0.4 : 1 }}>
      <Apple.AppleAuthenticationButton
        buttonType={Apple.AppleAuthenticationButtonType.CONTINUE}
        buttonStyle={Apple.AppleAuthenticationButtonStyle[white ? "WHITE" : "BLACK"]}
        cornerRadius={height / 2}
        style={{ height, width: "100%" }}
        onPress={onPress}
      />
    </View>
  );
}
