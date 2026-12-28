import { useEffect, useState } from "react";
import { View } from "react-native";
import { Box } from "../kit/box";
import { Button } from "../kit/button";
import { T } from "../kit/text";
import { useLook } from "../look/look";
import { byOs, isIphone } from "../look/os";
import type { Dialog } from "./dialog";

let open: ((dialog: Dialog) => void) | null = null;
export const askUser = (dialog: Dialog): void => open?.(dialog);

/** A browser gets one that looks like it. */
export function DialogHost() {
  const { c } = useLook();
  const [dialog, setDialog] = useState<Dialog | null>(null);
  useEffect(() => {
    open = setDialog;
    return () => {
      open = null;
    };
  }, []);
  if (!dialog) return null;
  return (
    <View
      style={{
        position: "absolute",
        inset: 0,
        backgroundColor: byOs("rgba(0,0,0,0.22)", "rgba(0,0,0,0.36)"),
        alignItems: "center",
        justifyContent: "center",
        padding: 20,
      }}
    >
      <View
        role="alertdialog"
        aria-label={dialog.title}
        style={{
          width: byOs(300, 320),
          borderRadius: byOs(34, 28),
          padding: byOs(18, 24),
          backgroundColor: c.sheet,
          gap: 16,
        }}
      >
        <Box gap={6} px={byOs(6, 0)} pt={4}>
          <T k={byOs("row", "h2")} w={byOs(600, 500)}>
            {dialog.title}
          </T>
          {dialog.text ? (
            <T k="small" tone="soft">
              {dialog.text}
            </T>
          ) : null}
        </Box>
        <Box row={dialog.buttons.length < 3} gap={8} at="stretch" spread={isIphone ? "center" : "end"}>
          {dialog.buttons.map(({ name, kind = "main", run }) => (
            <Button
              key={name}
              small
              flex={isIphone && dialog.buttons.length < 3}
              narrow={!isIphone}
              kind={
                isIphone
                  ? kind === "main"
                    ? "main"
                    : kind === "danger"
                      ? "danger"
                      : "soft"
                  : kind === "danger"
                    ? "danger"
                    : "plain"
              }
              onPress={() => {
                setDialog(null);
                run?.();
              }}
            >
              {name}
            </Button>
          ))}
        </Box>
      </View>
    </View>
  );
}
