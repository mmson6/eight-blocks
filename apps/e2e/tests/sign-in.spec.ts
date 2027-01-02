import { only } from "../src/lists";
import { passkeyDevice } from "../src/ours";
import { linkIn, press, title } from "../src/shop";
import { DANA, expect, test } from "../src/test";

// Situations 3 and 4 of docs/FLOWS.md: signs in or joins, and what can go wrong.

test("joins with a code, and is welcomed once", { tag: "@s3" }, async ({ page, see, small, given }) => {
  await page.goto("/signin");
  await see("4.1");
  await page.getByLabel("Email").fill("dana@example.com");
  await page.getByRole("button", { name: "Email me a code" }).click();
  await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible();
  await see("4.2");
  const mail = await given.mail("dana@example.com", "sign_in_code");
  const code = /(\d{3}) (\d{3})/.exec(mail.subject);
  await page.getByLabel("Code").fill(`${code?.[1]}${code?.[2]}`);
  await expect(page).toHaveURL(/\/$/);
  if (!small) await expect(page.getByRole("link", { name: "Your account" })).toBeVisible();
  await given.mail("dana@example.com", "welcome");
});

test("saves a passkey, needs no code after that, and takes it away again", {
  annotation: only("A passkey is taken away from whoever should not have it."),
  tag: ["@s3", "@s42"],
}, async ({ page, given, stand, browserName }) => {
  test.skip(browserName !== "chromium", "Only Chromium lets a test have a device that keeps passkeys.");
  await given.signedIn(page.context(), stand.url, { email: DANA, name: "Dana Kim" });
  await passkeyDevice(page);
  await page.goto("/account");
  await press(page, "Sign in here without a code from now on");
  const remove = page.getByRole("button", { name: /^Remove the passkey/ });
  await expect(remove).toBeVisible();
  const mail = await given.mail(DANA, "passkey_added");
  expect(mail.subject).toBe("A new passkey for your account");

  await page.context().clearCookies();
  await page.goto("/signin?next=/account");
  await press(page, "Use a passkey");
  await expect(page).toHaveURL(/\/account$/);
  await expect(page.getByLabel("Email")).toHaveValue(DANA);

  // She has been in here for longer than a day. Then a code comes first.
  await given.ask("oldSession", { email: DANA });
  await press(page, "Add one for this device");
  await press(page, "Sign in once more");
  await expect(title(page)).toHaveText("Sign in or join");
  await expect(page.getByLabel("Email")).toHaveValue(DANA);
  await press(page, "Use a passkey");
  await expect(page).toHaveURL(/\/account$/);

  // It was not she who has saved it. The button in the email signs everybody out, and the passkey opens nothing anymore.
  await page.goto(linkIn(mail.html, "sign-everyone-out"));
  await press(page, "Sign everyone out");
  await expect(title(page)).toHaveText("Everybody is out.");
  await page.goto("/signin?next=/account");
  await press(page, "Use a passkey");
  await expect(page.getByText(/^We do not know this passkey\./)).toBeVisible();
});

test("a wrong code, and one that no longer works", { tag: "@s4" }, async ({ page, see, given }) => {
  await page.goto("/signin");
  await page.getByLabel("Email").fill("dana@example.com");
  await page.getByRole("button", { name: "Email me a code" }).click();
  const mail = await given.mail("dana@example.com", "sign_in_code");
  const right = mail.subject.replace(/\D/g, "");
  const wrong = right === "111111" ? "222222" : "111111";
  await page.getByLabel("Code").fill(wrong);
  await expect(page.getByText("That code is not right. You have 4 more tries.")).toBeVisible();
  await see("4.8");
  for (const left of [3, 2, 1]) {
    await page.getByLabel("Code").fill("");
    await page.getByLabel("Code").fill(wrong);
    await expect(page.getByText(`You have ${left} more`)).toBeVisible();
  }
  await page.getByLabel("Code").fill("");
  await page.getByLabel("Code").fill(wrong);
  await expect(page.getByRole("heading", { name: "That code no longer works" })).toBeVisible();
  await see("4.11");
  await page.getByRole("button", { name: "Send a new code" }).click();
  await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible();
});

test("goes back to where they were, and never to another site", {
  annotation: only("A link cannot send somebody who signs in to another site."),
}, async ({ page, given }) => {
  await page.goto("/signin?next=//evil.example");
  await page.getByLabel("Email").fill("dana@example.com");
  await page.getByRole("button", { name: "Email me a code" }).click();
  const mail = await given.mail("dana@example.com", "sign_in_code");
  await page.getByLabel("Code").fill(mail.subject.replace(/\D/g, ""));
  await expect(page).toHaveURL(/^http:\/\/localhost:\d+\/$/);
});
