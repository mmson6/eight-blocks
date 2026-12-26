import { expect, test } from "../src/test";

// Situations 3 and 4 of docs/FLOWS.md: signs in or joins, and what can go wrong.

test("joins with a code, and is welcomed once", { tag: "@s3" }, async ({ page, see, seeMail, small }) => {
  await page.goto("/signin");
  await see("4.1");
  await page.getByLabel("Email").fill("dana@example.com");
  await page.getByRole("button", { name: "Email me a code" }).click();
  await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible();
  await see("4.2");
  const mail = await seeMail("5.1", "dana@example.com", "sign_in_code");
  const code = /(\d{3}) (\d{3})/.exec(mail.subject);
  await page.getByLabel("Code").fill(`${code?.[1]}${code?.[2]}`);
  await expect(page).toHaveURL(/\/$/);
  if (!small) await expect(page.getByRole("link", { name: "Your account" })).toBeVisible();
  await seeMail("5.28", "dana@example.com", "welcome");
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

test("goes back to where they were, and never to another site", async ({ page, given }) => {
  await page.goto("/signin?next=//evil.example");
  await page.getByLabel("Email").fill("dana@example.com");
  await page.getByRole("button", { name: "Email me a code" }).click();
  const mail = await given.mail("dana@example.com", "sign_in_code");
  await page.getByLabel("Code").fill(mail.subject.replace(/\D/g, ""));
  await expect(page).toHaveURL(/^http:\/\/localhost:\d+\/$/);
});
