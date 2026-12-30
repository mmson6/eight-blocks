import { TextInput } from "react-native";
import { useHowItIs } from "../shop/tablet-state";

/** What stands in the field, so that "delete" has something to take away. */
const REST = "-";

/**
 * A keyboard in front of a tablet presses our large keys, too: digits, the point, delete and Return (rule 11). Only while one is connected. The
 * field that hears it takes the focus, and without a keyboard that would only disturb whoever has the screen read aloud.
 */
export function FromKeyboard({
  onKey,
  onReturn,
}: {
  readonly onKey: (key: string) => void;
  readonly onReturn?: (() => void) | undefined;
}) {
  if (!useHowItIs()?.hasKeyboard) return null;
  return (
    <TextInput
      autoFocus
      showSoftInputOnFocus={false}
      caretHidden
      contextMenuHidden
      // Or an iPad shows its bar with suggestions and a microphone below our keys.
      disableKeyboardShortcuts
      autoCorrect={false}
      spellCheck={false}
      aria-hidden
      accessible={false}
      importantForAccessibility="no-hide-descendants"
      value={REST}
      onChangeText={(text) => {
        if (text.length < REST.length) return onKey("back");
        for (const key of text.replace(REST, "")) if (/[\d.]/.test(key)) onKey(key);
      }}
      onSubmitEditing={onReturn}
      submitBehavior="submit"
      style={{ position: "absolute", width: 1, height: 1, opacity: 0 }}
    />
  );
}
