import { Box } from "@eightblocks/phone/kit/box";
import { OnSheet, useLook } from "@eightblocks/phone/look/look";
import { byOs } from "@eightblocks/phone/look/os";
import { type ReactNode, useEffect } from "react";
import { BackHandler, Pressable, ScrollView, StyleSheet } from "react-native";

/** A card that hangs under the bar of a tablet, over the page. A tap beside it closes it. */
export function Popover({
  top,
  onClose,
  label,
  children,
}: {
  readonly top: number;
  readonly onClose: () => void;
  readonly label: string;
  readonly children: ReactNode;
}) {
  const { c, height } = useLook();
  useEffect(() => {
    const back = BackHandler.addEventListener("hardwareBackPress", () => {
      onClose();
      return true;
    });
    return () => back.remove();
  }, [onClose]);
  return (
    <>
      <Pressable
        aria-label="Close"
        onPress={onClose}
        style={[StyleSheet.absoluteFill, { backgroundColor: "rgba(0,0,0,0.18)" }]}
      />
      <Box
        role="dialog"
        aria-label={label}
        aria-modal
        bg={c.sheet}
        round={byOs(30, 28)}
        style={{
          position: "absolute",
          top,
          right: 20,
          width: 432,
          maxHeight: height - top - 24,
          overflow: "hidden",
          boxShadow: "0px 18px 60px rgba(0,0,0,0.28)",
        }}
      >
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ padding: 18, gap: 12 }}>
          <OnSheet>{children}</OnSheet>
        </ScrollView>
      </Box>
    </>
  );
}
