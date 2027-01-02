import type { AppleButtonProps } from "./apple-button.types";
import { Press } from "./press";
import { T } from "./text";

/** A browser has no button of Apple. This one stands in its place on our pictures. */
export function AppleButton({ onPress, busy, white, height }: AppleButtonProps) {
  return (
    <Press
      feel="card"
      round={height / 2}
      busy={busy}
      onPress={onPress}
      style={{
        height,
        alignSelf: "stretch",
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: white ? "#FFFFFF" : "#000000",
      }}
    >
      <T k="button" color={white ? "#000000" : "#FFFFFF"}>
        Continue with Apple
      </T>
    </Press>
  );
}
