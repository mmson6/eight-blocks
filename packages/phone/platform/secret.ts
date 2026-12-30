import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";
import { IS_FOR_SHOPS } from "../api/site";
import { keep, keptValue } from "./kept-value";

/** The keychain of the phone, for what signs somebody in. */
type Name = "cookies";

/**
 * Our server wakes the app for its widgets, also while the phone lies there locked. So it can be read from the first time on that they unlock it.
 * Somebody who sets up a new iPhone from the old one is still signed in to the app for customers. A tablet of a shop is not: a new iPad that is
 * set up from it would be the same one twice, so there the key stays where it is, and the new one asks whose it is.
 */
const HOW: SecureStore.SecureStoreOptions = {
  keychainAccessible: IS_FOR_SHOPS
    ? SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY
    : SecureStore.AFTER_FIRST_UNLOCK,
};

const write = (name: Name, value: string): void => {
  try {
    SecureStore.setItem(name, value, HOW);
  } catch {
    // The phone does not keep it. Then they are signed in until the app is closed, and nothing else breaks.
  }
};

/** The phone was switched on and nobody has unlocked it yet. Then an iPhone reads nothing, and that does not mean that there is nothing. */
function isShut(): boolean {
  if (Platform.OS !== "ios") return false;
  try {
    SecureStore.getItem("cookies", HOW);
    return false;
  } catch (error) {
    // Every other mistake means that this phone has no keychain for us, and then we go on without one.
    return /interaction is not allowed/i.test(String(error));
  }
}

// On an iPhone the keychain outlives the app: whoever deletes the app and loads it again would still be signed in, and does not expect
// that. So the first start empties it. It does not delete: that takes a moment, and the first call would still go out with the old name.
if (!isShut() && keptValue<boolean>("first_opened") !== true) {
  write("cookies", "");
  keep("first_opened", true);
}

export const secret = {
  isShut,
  get: (name: Name): string | null => {
    try {
      return SecureStore.getItem(name, HOW) || null;
    } catch {
      // The phone was set up anew from a copy, and its key is another one.
      return null;
    }
  },
  set: write,
};
