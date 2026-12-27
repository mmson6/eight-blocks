import { generateKeyPairSync } from "node:crypto";
import { shopStatus } from "@eightblocks/contracts";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { adminUrl, type StageForTest, startStage } from "./harness";

// "Continue with Apple", as far as it goes without Apple: where we send somebody, and that they can come back. Apple sends
// them back with a form of its own page, and every other page that does that is turned away.

const WEB = "http://localhost:3000";
const APPLE = "https://appleid.apple.com";
const BACK = "/v1/auth/callback/apple";

describe.skipIf(!adminUrl)("with Apple", () => {
  let stage: StageForTest;
  beforeAll(async () => {
    const { privateKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
    stage = await startStage({
      APPLE_CLIENT_ID: "market.eightblocks.web",
      APPLE_TEAM_ID: "TEAM123456",
      APPLE_KEY_ID: "KEY1234567",
      APPLE_PRIVATE_KEY: privateKey
        .export({ type: "pkcs8", format: "pem" })
        .toString()
        .replaceAll("\n", "\\n"),
    });
  });
  afterAll(() => stage.close());

  const comesBack = (url: string, origin: string) =>
    stage.server.inject({
      method: "POST",
      url,
      headers: { origin, "content-type": "application/x-www-form-urlencoded" },
      payload: "code=c0de&state=st4te",
    });

  it("offers it, and sends people to Apple with the address of our website", async () => {
    const browser = stage.browser();
    expect((await browser.call(shopStatus, {})).signInWith).toEqual(["apple"]);
    const answer = await browser.raw({
      method: "POST",
      url: "/v1/auth/sign-in/social",
      headers: { origin: WEB },
      body: { provider: "apple", callbackURL: "/orders", errorCallbackURL: "/signin?with=apple" },
    });
    const to = new URL((answer.json() as { url: string }).url);
    expect(`${to.origin}${to.pathname}`).toBe(`${APPLE}/auth/authorize`);
    expect(Object.fromEntries(to.searchParams)).toMatchObject({
      client_id: "market.eightblocks.web",
      redirect_uri: `${WEB}${BACK}`,
      response_mode: "form_post",
      state: expect.any(String),
    });
  });

  it("lets them come back with the form of Apple, and of nobody else", async () => {
    const back = await comesBack(BACK, APPLE);
    expect(back.statusCode).toBe(302);
    expect(back.headers.location).toBe(`${WEB}${BACK}?code=c0de&state=st4te`);
    // Without what we gave them they begin again on our own page.
    const next = await stage.server.inject({ method: "GET", url: `${BACK}?code=c0de&state=st4te` });
    expect(String(next.headers.location)).toMatch(/^http:\/\/localhost:3000\/signin\?error=/);

    expect((await comesBack(BACK, "https://evil.example")).statusCode).toBe(403);
    // Only there. Apple has no other business with us.
    expect((await comesBack("/v1/auth/sign-out", APPLE)).statusCode).toBe(403);
    expect((await comesBack("/v1/me/addresses", APPLE)).statusCode).toBe(403);
  });
});
