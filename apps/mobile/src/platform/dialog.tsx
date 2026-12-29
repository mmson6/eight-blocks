import { useEffect, useState } from "react";
import { Alert, ScrollView, View } from "react-native";
import { Box } from "../kit/box";
import { Button, type ButtonKind } from "../kit/button";
import { T } from "../kit/text";
import { useLook } from "../look/look";
import { byOs, isBrowser, isIphone } from "../look/os";
import { useIsLocked } from "../me/lock";
import { OwnWindow } from "./own-window";

export interface DialogButton {
  readonly name: string;
  /** "cancel" leaves everything as it is, "danger" takes something away. */
  readonly kind?: "main" | "cancel" | "danger";
  readonly run?: () => void;
}
export interface Dialog {
  readonly title: string;
  readonly text?: string;
  readonly buttons: readonly DialogButton[];
}

const STYLE = { main: "default", cancel: "cancel", danger: "destructive" } as const;
const KIND: Readonly<Record<keyof typeof STYLE, ButtonKind>> = {
  main: byOs("main", "plain"),
  danger: "danger",
  cancel: byOs("soft", "plain"),
};

let open: ((dialog: Dialog) => void) | null = null;

/** A question in the middle of the screen: for what must be read before anything goes on. */
export function askUser(dialog: Dialog): void {
  if (!isIphone || isBrowser) {
    open?.(dialog);
    return;
  }
  const { title, text, buttons } = dialog;
  Alert.alert(
    title,
    text,
    buttons.map(({ name, kind = "main", run }, i) => ({
      text: name,
      style: STYLE[kind],
      // Since iOS 26 the phone paints this one. Before, it is written in bold.
      isPreferred: kind === "main" && i === buttons.length - 1,
      ...(run ? { onPress: run } : {}),
    })),
    { cancelable: true },
  );
}

/** An iPhone has its own. The one of Android still has square corners and capitals, so ours is drawn, and the one for a browser. */
export function DialogHost() {
  const { c } = useLook();
  const isLocked = useIsLocked();
  const [dialog, setDialog] = useState<Dialog | null>(null);
  useEffect(() => {
    open = setDialog;
    return () => {
      open = null;
    };
  }, []);
  if (!dialog || isLocked) return null;
  const close = () => setDialog(null);
  const isSideBySide = dialog.buttons.length < 3;
  return (
    <OwnWindow close={close} fades>
      <View
        // Android closes it when somebody presses beside it, an iPhone does not.
        onStartShouldSetResponder={() => !isIphone}
        onResponderRelease={close}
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
          onStartShouldSetResponder={() => true}
          style={{
            width: byOs(300, 320),
            maxWidth: "100%",
            maxHeight: "100%",
            borderRadius: byOs(34, 28),
            padding: byOs(18, 24),
            backgroundColor: c.sheet,
            gap: 16,
          }}
        >
          <ScrollView bounces={false} style={{ flexGrow: 0 }}>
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
          </ScrollView>
          <Box
            row={isSideBySide}
            wrap={isSideBySide && !isIphone}
            gap={8}
            at="stretch"
            spread={isIphone ? "center" : "end"}
          >
            {dialog.buttons.map(({ name, kind = "main", run }) => (
              <Button
                key={name}
                small
                flex={isIphone && isSideBySide}
                narrow={!isIphone}
                kind={KIND[kind]}
                onPress={() => {
                  close();
                  run?.();
                }}
              >
                {name}
              </Button>
            ))}
          </Box>
        </View>
      </View>
    </OwnWindow>
  );
}
