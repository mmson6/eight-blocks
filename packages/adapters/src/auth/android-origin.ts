/**
 * Where a passkey is used, the phone says by whom. A browser and an iPhone name our address. An Android phone names the key that signs our app,
 * by its SHA-256 (developer.android.com, "Verify origin" of Credential Manager). `print`: "14:6D:E9:…", as Google Play shows it.
 */
export const androidOrigin = (print: string): string =>
  `android:apk-key-hash:${Buffer.from(print.replaceAll(":", ""), "hex").toString("base64url")}`;
