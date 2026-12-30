import { createVerify, generateKeyPairSync } from "node:crypto";
import type { WalletCard } from "@eightblocks/core";
import { afterEach, describe, expect, it, vi } from "vitest";
import { makeGoogleWallet } from "./google-wallet";

const rsa = generateKeyPairSync("rsa", { modulusLength: 2048 });
const now = new Date("2027-04-20T14:00:00Z");
const make = () =>
  makeGoogleWallet(
    {
      issuer: "3388000000012345678",
      email: "cards@eight-blocks.iam.gserviceaccount.com",
      privateKey: rsa.privateKey.export({ type: "pkcs8", format: "pem" }).toString().replaceAll("\n", "\\n"),
      webUrl: "https://eightblocks.market",
    },
    () => now,
  );
const card: WalletCard = {
  serial: "0c1f6f0e-5a55-4f0b-9d3e-0d4d2f1f7a11",
  about: "Pick up at Blue Door Roasters",
  colors: { field: "#F2C6AE", ink: "#2A1710", soft: "#6B4636" },
  when: { key: "when", label: "Pick up", says: "Wed, Apr 21" },
  name: { key: "name", label: "Name", says: "Dana K." },
  at: { key: "at", label: "At", says: "Blue Door Roasters" },
  rows: [{ key: "open", label: "Wed, Apr 21", says: "10:00 am – 3:00 pm" }],
  behind: [{ key: "inside", label: "In the bag", says: "1 × Guji Hambela" }],
  scan: { holds: "https://eightblocks.market/x", below: "4711 · Paid" },
  near: null,
  picture: null,
  opens: "https://eightblocks.market/orders/EB-1042",
  until: null,
  isOver: false,
};

interface Heard {
  readonly method: string;
  readonly path: string;
  readonly body: Record<string, unknown>;
}
/** Google, as far as we need it: it keeps what somebody makes, and does not know what nobody has made. */
function pretendGoogle() {
  const kept = new Map<string, unknown>();
  const heard: Heard[] = [];
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    if (url.startsWith("https://oauth2.googleapis.com/")) {
      const { assertion } = Object.fromEntries(new URLSearchParams(String(init.body)));
      const claims = JSON.parse(Buffer.from(assertion?.split(".")[1] ?? "", "base64url").toString());
      expect(claims.scope).toBe("https://www.googleapis.com/auth/wallet_object.issuer");
      return Response.json({ access_token: "a-word", expires_in: 3600 });
    }
    expect(new Headers(init.headers).get("authorization")).toBe("Bearer a-word");
    const path = decodeURIComponent(
      url.replace("https://walletobjects.googleapis.com/walletobjects/v1/", ""),
    );
    const body = JSON.parse(String(init.body)) as Record<string, unknown>;
    heard.push({ method: String(init.method), path, body });
    const id = `${path.split("/")[0]}/${String(body.id)}`;
    if (init.method === "PUT" && !kept.has(id)) return new Response("{}", { status: 404 });
    kept.set(id, body);
    return Response.json(body);
  });
  return { kept, heard };
}
afterEach(() => vi.unstubAllGlobals());

describe("a card for Google Wallet", () => {
  it("is made once and changed after that, and what all cards have in common is told once", async () => {
    const { heard } = pretendGoogle();
    const google = make();
    await google.keepAtGoogle(card);
    await google.keepAtGoogle({ ...card, isOver: true });
    expect(heard.map((h) => `${h.method} ${h.path}`)).toEqual([
      "PUT genericClass/3388000000012345678.pickup",
      "POST genericClass",
      `PUT genericObject/3388000000012345678.${card.serial}`,
      "POST genericObject",
      `PUT genericObject/3388000000012345678.${card.serial}`,
    ]);
    expect(heard[3]?.body).toMatchObject({
      classId: "3388000000012345678.pickup",
      state: "ACTIVE",
      hexBackgroundColor: "#F2C6AE",
      header: { defaultValue: { value: "Dana K." } },
      barcode: { type: "QR_CODE", value: "https://eightblocks.market/x", alternateText: "4711 · Paid" },
      textModulesData: expect.arrayContaining([
        { id: "at", header: "At", body: "Blue Door Roasters" },
        { id: "open", header: "Wed, Apr 21", body: "10:00 am – 3:00 pm" },
      ]),
    });
    expect(heard[4]?.body).toMatchObject({ state: "EXPIRED" });
    expect(heard[4]?.body).not.toHaveProperty("barcode");
  });

  it("names only its number in the link, and we have signed it", () => {
    const link = make().googleLink(card.serial, now);
    const [head = "", claims = "", signature = ""] = link
      .replace("https://pay.google.com/gp/v/save/", "")
      .split(".");
    expect(JSON.parse(Buffer.from(claims, "base64url").toString())).toMatchObject({
      aud: "google",
      typ: "savetowallet",
      payload: { genericObjects: [{ id: `3388000000012345678.${card.serial}` }] },
    });
    // A longer one is cut off by some browsers.
    expect(link.length).toBeLessThan(1_800);
    expect(
      createVerify("sha256")
        .update(`${head}.${claims}`)
        .verify(rsa.publicKey, Buffer.from(signature, "base64url")),
    ).toBe(true);
  });

  it("waits when Google is silent, and says so when Google refuses", async () => {
    vi.stubGlobal("fetch", async (url: string) =>
      url.startsWith("https://oauth2.")
        ? Response.json({ access_token: "a-word" })
        : new Response("", { status: 503 }),
    );
    await expect(make().keepAtGoogle(card)).rejects.toThrow(/Google Wallet/);
    vi.stubGlobal("fetch", async (url: string) =>
      url.startsWith("https://oauth2.")
        ? Response.json({ access_token: "a-word" })
        : new Response('{"error":"Invalid color"}', { status: 400 }),
    );
    await expect(make().keepAtGoogle(card)).rejects.toThrow(/400 .*Invalid color/);
  });
});
