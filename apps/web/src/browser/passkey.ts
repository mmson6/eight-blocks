"use client";

import { ApiError } from "@eightblocks/contracts";
import { auth } from "./sign-in";

// A passkey is a key that the device keeps and shows with a finger, a face or its code (Web 10.18). The browser does the
// work, and the sign-in library on our server checks the signature. Nothing secret ever stands in a page.

export const knowsPasskeys = (): boolean =>
  typeof PublicKeyCredential !== "undefined" &&
  "parseRequestOptionsFromJSON" in PublicKeyCredential &&
  "parseCreationOptionsFromJSON" in PublicKeyCredential;

const mustBeThere = () => {
  if (!knowsPasskeys()) throw new ApiError("no_passkeys_here", 0);
};
/** They closed the window of the device, or waited too long. */
const orClosed = async (ask: Promise<Credential | null>): Promise<PublicKeyCredential> => {
  const got = await ask.catch(() => null);
  if (!got) throw new ApiError("passkey_closed", 0);
  return got as PublicKeyCredential;
};

export async function showPasskey(): Promise<void> {
  mustBeThere();
  const options = await auth<PublicKeyCredentialRequestOptionsJSON>("/passkey/generate-authenticate-options");
  const got = await orClosed(
    navigator.credentials.get({ publicKey: PublicKeyCredential.parseRequestOptionsFromJSON(options) }),
  );
  await auth("/passkey/verify-authentication", { response: got.toJSON() });
}

/** `isProof`: they are signed in with it at once. Our own pages want that (Web 10.18). */
export async function makePasskey(name: string, isProof = false): Promise<void> {
  mustBeThere();
  const options = await auth<PublicKeyCredentialCreationOptionsJSON>("/passkey/generate-register-options");
  const got = await orClosed(
    navigator.credentials.create({ publicKey: PublicKeyCredential.parseCreationOptionsFromJSON(options) }),
  );
  await auth("/passkey/verify-registration", {
    response: got.toJSON(),
    name,
    ...(isProof ? { createSession: true } : {}),
  });
}

/** One of the keys of an account, with the name of the device on which it was made. */
export interface Passkey {
  readonly id: string;
  readonly name: string | null;
  readonly createdAt: string;
}
export const listPasskeys = (): Promise<readonly Passkey[]> => auth("/passkey/list-user-passkeys");
export const dropPasskey = (id: string): Promise<unknown> => auth("/passkey/delete-passkey", { id });

export const passkeyWords = (error: unknown): string | null => {
  const code = error instanceof ApiError ? error.code : "";
  if (code === "no_passkeys_here") return "This browser cannot do it. Use a newer one, or your phone.";
  if (code === "passkey_closed") return "Nothing was shown. Try it again.";
  if (code === "PASSKEY_NOT_FOUND") return "We do not know this passkey. Use the one you made here.";
  if (code === "PROVE_IT_FIRST") return "Show the passkey you have first.";
  return null;
};
