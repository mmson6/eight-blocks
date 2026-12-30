import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { androidOrigin } from "./android-origin";

describe("the word of our app on Android", () => {
  it("is the print of its key, in the letters of a web address", () => {
    const bytes = createHash("sha256").update("the certificate of our app").digest();
    const shown = [...bytes].map((b) => b.toString(16).padStart(2, "0").toUpperCase()).join(":");
    expect(androidOrigin(shown)).toBe(`android:apk-key-hash:${bytes.toString("base64url")}`);
    expect(androidOrigin(shown)).toMatch(/^android:apk-key-hash:[\w-]{43}$/);
  });
});
