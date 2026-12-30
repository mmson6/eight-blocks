/** Only for tests: a browser has passkeys of its own, and a test that wants them gives it something that keeps them (`window.hasKeys`). */
export const knowsPasskeys = (): boolean => (globalThis as { hasKeys?: boolean }).hasKeys === true;

type KeyShown = object | "closed" | "failed";
const orClosed = async (window: Promise<Credential | null>): Promise<KeyShown> => {
  const key = (await window.catch(() => null)) as PublicKeyCredential | null;
  return key ? (key.toJSON() as object) : "closed";
};
export const showKey = (asks: unknown): Promise<KeyShown> =>
  orClosed(
    navigator.credentials.get({
      publicKey: PublicKeyCredential.parseRequestOptionsFromJSON(
        asks as PublicKeyCredentialRequestOptionsJSON,
      ),
    }),
  );
export const makeKey = (asks: unknown): Promise<KeyShown> =>
  orClosed(
    navigator.credentials.create({
      publicKey: PublicKeyCredential.parseCreationOptionsFromJSON(
        asks as PublicKeyCredentialCreationOptionsJSON,
      ),
    }),
  );
