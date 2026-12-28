import { GoogleSignin } from "@react-native-google-signin/google-signin";
import * as AppleAuthentication from "expo-apple-authentication";
import Constants from "expo-constants";
import * as Crypto from "expo-crypto";
import { IS_AT_HOME } from "../api/site";
import { isIphone } from "../look/os";

/** What Apple or Google gives the app about somebody. The server reads it and believes nothing else. */
export interface Letter {
  readonly token: string;
  readonly nonce?: string;
  /** Apple says the name only the first time. */
  readonly name?: { readonly firstName: string; readonly lastName: string };
}

/**
 * Which of the ways that the server knows this phone has, too. Apple has no way in for the app of an Android phone: whoever made the
 * account there signs in with a code to the same email.
 */
export const canAsk = (way: "apple" | "google"): boolean =>
  way === "apple"
    ? isIphone && !IS_AT_HOME
    : Boolean(extra("googleWeb") && (!isIphone || extra("googleIos")));

const extra = (key: string): string | undefined =>
  (Constants.expoConfig?.extra as Record<string, string | undefined> | undefined)?.[key];

/** null: they closed the question of the phone. */
export async function askApple(): Promise<Letter | null> {
  const nonce = Crypto.randomUUID();
  try {
    const { identityToken, fullName } = await AppleAuthentication.signInAsync({
      requestedScopes: [
        AppleAuthentication.AppleAuthenticationScope.FULL_NAME,
        AppleAuthentication.AppleAuthenticationScope.EMAIL,
      ],
      nonce,
    });
    if (!identityToken) return null;
    return {
      token: identityToken,
      nonce,
      ...(fullName?.givenName
        ? { name: { firstName: fullName.givenName, lastName: fullName.familyName ?? "" } }
        : {}),
    };
  } catch (error) {
    if ((error as { code?: string }).code === "ERR_REQUEST_CANCELED") return null;
    throw error;
  }
}

let isReady = false;
export async function askGoogle(): Promise<Letter | null> {
  if (!isReady) {
    const [webClientId, iosClientId] = [extra("googleWeb"), extra("googleIos")];
    GoogleSignin.configure({
      ...(webClientId ? { webClientId } : {}),
      ...(iosClientId ? { iosClientId } : {}),
    });
    isReady = true;
  }
  if (!isIphone) await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });
  const answer = await GoogleSignin.signIn();
  if (answer.type !== "success" || !answer.data.idToken) return null;
  return { token: answer.data.idToken };
}

/** Next time Google asks again whose account it is. */
export async function forgetGoogle(): Promise<void> {
  if (isReady) await GoogleSignin.signOut().catch(() => null);
}
