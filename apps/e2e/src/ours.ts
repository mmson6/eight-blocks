import { title } from "./shop";
import { expect, type Given, type Page } from "./test";

/** The people on our own staff list. */
export const US = {
  mike: { email: "mike@eightblocks.example", name: "Mike Son" },
  jamie: { email: "jamie@eightblocks.example", name: "Jamie Cole" },
} as const;

/** This page of ours, as this one of us, who has shown their passkey today. */
export async function workAsUs(
  page: Page,
  given: Given,
  url: string,
  path = "",
  who: keyof typeof US = "mike",
): Promise<void> {
  await page.context().clearCookies();
  await given.signedIn(page.context(), url, { ...US[who], passkey: true });
  await page.goto(`/admin${path}`);
  await expect(title(page)).toBeVisible();
}

/**
 * A device that makes passkeys and shows them, as if somebody put a finger on it. Only Chromium lets a test have one, so
 * the test of the sign-in itself runs there.
 */
export async function passkeyDevice(page: Page): Promise<void> {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("WebAuthn.enable");
  await cdp.send("WebAuthn.addVirtualAuthenticator", {
    options: {
      protocol: "ctap2",
      transport: "internal",
      hasResidentKey: true,
      hasUserVerification: true,
      isUserVerified: true,
      automaticPresenceSimulation: true,
    },
  });
}
