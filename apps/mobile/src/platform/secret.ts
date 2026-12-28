import * as SecureStore from "expo-secure-store";
import { keep, keptValue } from "./kept-value";

/** The keychain of the phone, for what signs somebody in. */
type Name = "cookies";

const write = (name: Name, value: string): void => {
  try {
    SecureStore.setItem(name, value);
  } catch {
    // The phone does not keep it. Then they are signed in until the app is closed, and nothing else breaks.
  }
};

// On an iPhone the keychain outlives the app: whoever deletes the app and loads it again would still be signed in, and does not expect
// that. So the first start empties it. It does not delete: that takes a moment, and the first call would still go out with the old name.
if (keptValue<boolean>("first_opened") !== true) {
  write("cookies", "");
  keep("first_opened", true);
}

export const secret = {
  get: (name: Name): string | null => {
    try {
      return SecureStore.getItem(name) || null;
    } catch {
      // The phone was set up anew from a copy, and its key is another one.
      return null;
    }
  },
  set: write,
};
