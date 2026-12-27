import { generateKeyPairSync, verify } from "node:crypto";
import { describe, expect, it } from "vitest";
import { appleSecrets } from "./apple-secret";

const { privateKey, publicKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
const pem = privateKey.export({ type: "pkcs8", format: "pem" }).toString();
const ours = {
  clientId: "market.eightblocks.web",
  teamId: "TEAM123456",
  keyId: "KEY1234567",
  privateKey: pem,
};
const read = (part = "") => JSON.parse(Buffer.from(part, "base64url").toString()) as Record<string, unknown>;

describe("the secret for Apple", () => {
  it("is signed with our key, names us, and is good for a month", () => {
    const at = new Date("2027-07-18T14:00:00Z");
    const [head, body, signature = ""] = appleSecrets(ours, () => at)().split(".");
    expect(read(head)).toEqual({ alg: "ES256", kid: "KEY1234567" });
    expect(read(body)).toEqual({
      iss: "TEAM123456",
      sub: "market.eightblocks.web",
      aud: "https://appleid.apple.com",
      iat: at.getTime() / 1000,
      exp: at.getTime() / 1000 + 30 * 86_400,
    });
    const isOurs = verify(
      "sha256",
      Buffer.from(`${head}.${body}`),
      { key: publicKey, dsaEncoding: "ieee-p1363" },
      Buffer.from(signature, "base64url"),
    );
    expect(isOurs).toBe(true);
  });

  it("is made anew each day, however long the server runs", () => {
    let at = new Date("2027-07-18T14:00:00Z");
    const secret = appleSecrets(ours, () => at);
    const first = secret();
    at = new Date("2027-07-18T20:00:00Z");
    expect(secret()).toBe(first);
    at = new Date("2028-07-18T14:00:00Z");
    expect(read(secret().split(".")[1]).exp).toBe(at.getTime() / 1000 + 30 * 86_400);
  });

  it("takes the key in one line, and says at the start when it is none", () => {
    const oneLine = { ...ours, privateKey: pem.replaceAll("\n", "\\n") };
    expect(appleSecrets(oneLine, () => new Date())()).toMatch(/^[\w-]+\.[\w-]+\.[\w-]+$/);
    expect(() => appleSecrets({ ...ours, privateKey: "no key" }, () => new Date())).toThrow(
      "APPLE_PRIVATE_KEY",
    );
  });
});
