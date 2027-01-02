import { Box } from "@eightblocks/phone/kit/box";
import { OnSheet, useLook } from "@eightblocks/phone/look/look";
import { byOs } from "@eightblocks/phone/look/os";
import { useBackButton } from "@eightblocks/phone/platform/back-button";
import type { ReactNode } from "react";
import { Pressable, ScrollView, StyleSheet } from "react-native";
import { RAIL, useRoom } from "./shape";

/** A card that hangs under the bar of a tablet, over the page. A tap beside it closes it. `fromRail`: it stands beside the end of the left bar. */
export function Popover({
  top,
  fromRail = false,
  onClose,
  label,
  children,
}: {
  readonly top: number;
  readonly fromRail?: boolean;
  readonly onClose: () => void;
  readonly label: string;
  readonly children: ReactNode;
}) {
  const { c, height } = useLook();
  const { bottom } = useRoom();
  useBackButton(() => {
    onClose();
    return true;
  });
  return (
    <>
      <Pressable
        role="button"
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
          ...(fromRail ? { bottom, left: RAIL + 12 } : { top, right: 20 }),
          width: 432,
          maxHeight: height - (fromRail ? bottom : 24) - top,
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
