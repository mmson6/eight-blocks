import { useQuery } from "@tanstack/react-query";
import { Platform } from "react-native";
import { ApiError } from "../api/ask";
import { auth } from "../api/auth";
import { queries } from "../api/query";
import { isIphone } from "../look/os";
import { isAndroidTablet } from "../look/tablet";
import { makeKey, showKey } from "../platform/passkey";

/** One of the keys of an account. The same one can be on several devices of theirs, because Apple and Google pass it on. */
export interface Passkey {
  readonly id: string;
  /** "iPhone": what we wrote down when it was made. */
  readonly name: string | null;
  readonly createdAt: string;
}

/** false: they closed the window of the phone. */
export async function comeInWithKey(): Promise<boolean> {
  const key = await showKey(await auth("/passkey/generate-authenticate-options"));
  if (key === "closed") return false;
  if (key === "failed") throw new ApiError("no_key_here", 0);
  await auth("/passkey/verify-authentication", { response: key });
  return true;
}

export type KeyMade = "made" | "closed" | "sign_in_first";
/** `sign_in_first`: they have been in here for longer than a day. Then a code by email says that it is still them. */
export async function makeKeyHere(name: string): Promise<KeyMade> {
  try {
    const key = await makeKey(await auth("/passkey/generate-register-options"));
    if (key === "closed") return "closed";
    if (key === "failed") throw new ApiError("key_not_kept", 0);
    await auth("/passkey/verify-registration", { response: key, name });
    return "made";
  } catch (error) {
    if (error instanceof ApiError && error.code === "SESSION_NOT_FRESH") return "sign_in_first";
    throw error;
  }
}

/** Under this name it stands in the list, so that somebody knows which one belongs to a lost phone. */
export const keyName = (): string =>
  isIphone
    ? Platform.OS === "ios" && Platform.isPad
      ? "iPad"
      : "iPhone"
    : `Android ${isAndroidTablet ? "tablet" : "phone"}`;

export const listKeys = (): Promise<readonly Passkey[]> => auth("/passkey/list-user-passkeys");
const LIST = { queryKey: ["passkeys"], queryFn: listKeys };
export const useKeys = (when: boolean) => useQuery({ ...LIST, enabled: when });
export const renewKeys = (): Promise<unknown> => queries.invalidateQueries({ queryKey: LIST.queryKey });
export const dropKey = (id: string): Promise<unknown> => auth("/passkey/delete-passkey", { id });

const TROUBLE: Readonly<Record<string, string>> = {
  PASSKEY_NOT_FOUND:
    "We do not know this passkey any more. Use another way in, and make a new one after that.",
  no_key_here: "This phone has no passkey for us. Use another way in, and save one after that.",
  key_not_kept: "Your phone did not keep it. A code by email always works.",
};
/** What a page says about a key that our server does not take, or that the phone does not have. */
export const keyTrouble = (error: ApiError): string | null => TROUBLE[error.code] ?? null;
