import * as Passkeys from "react-native-passkeys";
import { IS_AT_HOME } from "../api/site";

// A passkey is a key that the phone keeps and shows after a look at a face, a finger or its code. The phone does the work in a window of its
// own, and the sign-in library on our server checks the signature. We never get the key, and never a face.

/** A free account at Apple gives none to its apps, and an old Android phone does not know them. */
export const knowsPasskeys = (): boolean => !IS_AT_HOME && Passkeys.isSupported();

type Asked<T extends (...given: never[]) => unknown> = Parameters<T>[0];
/** `closed`: they closed the window of the phone. `failed`: it has no key for us, or could not keep one. An Android phone says nothing about it. */
export type KeyShown = object | "closed" | "failed";
const shown = (window: Promise<object | null>): Promise<KeyShown> =>
  window.then(
    (key) => key ?? "failed",
    (error: unknown) => (/cancel|interrupted/i.test(String(error)) ? "closed" : "failed"),
  );
export const showKey = (asks: unknown): Promise<KeyShown> =>
  shown(Passkeys.get(asks as Asked<typeof Passkeys.get>));
export const makeKey = (asks: unknown): Promise<KeyShown> =>
  shown(Passkeys.create(asks as Asked<typeof Passkeys.create>));
