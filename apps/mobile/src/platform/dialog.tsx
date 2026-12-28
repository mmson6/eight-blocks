import { Alert } from "react-native";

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

/** The question of the phone itself, in the middle of the screen: for what must be read before anything goes on. */
export function askUser({ title, text, buttons }: Dialog): void {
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

/** Only a browser needs a place for it. */
export const DialogHost = (): null => null;
