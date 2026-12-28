import * as Local from "expo-local-authentication";
import { byOs, isIphone } from "../look/os";

/**
 * How this phone knows its owner: "Face ID", "your fingerprint". Null: nothing is set up, not even a code, so there is nothing to ask
 * for.
 */
export async function ownWay(): Promise<string | null> {
  const level = await Local.getEnrolledLevelAsync();
  if (level === Local.SecurityLevel.NONE) return null;
  if (level === Local.SecurityLevel.SECRET) return byOs("your passcode", "your screen lock");
  const ways = await Local.supportedAuthenticationTypesAsync();
  if (ways.includes(Local.AuthenticationType.FACIAL_RECOGNITION)) return byOs("Face ID", "your face");
  return byOs("Touch ID", "your fingerprint");
}

/** The phone asks. After a face that it does not know it takes the code, so nobody is locked out. */
export async function isMe(why: string): Promise<boolean> {
  const { success } = await Local.authenticateAsync({
    promptMessage: why,
    cancelLabel: "Not now",
    ...(isIphone ? { fallbackLabel: "Use passcode" } : {}),
  });
  return success;
}
