import * as SecureStore from "expo-secure-store";
import { keep, keptValue } from "./kept-value";

/**
 * The keychain of the phone, for what signs somebody in. On an iPhone it outlives the app: whoever deletes the app and loads it again would
 * still be signed in, and does not expect that. So the first start empties it.
 */
const NAMES = ["cookies", "device"] as const;
type Name = (typeof NAMES)[number];

if (keptValue<boolean>("first_opened") !== true) {
  for (const name of NAMES) void SecureStore.deleteItemAsync(name);
  keep("first_opened", true);
}

export const secret = {
  get: (name: Name): string | null => {
    try {
      return SecureStore.getItem(name);
    } catch {
      // The phone was set up anew from a copy, and its key is another one.
      return null;
    }
  },
  set: (name: Name, value: string): void => SecureStore.setItem(name, value),
  remove: (name: Name): void => {
    void SecureStore.deleteItemAsync(name);
  },
};
