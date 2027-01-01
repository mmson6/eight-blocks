import { codeIn, expect, type Phone, test } from "../src/app";
import { only } from "../src/lists";
import { passkeyDevice } from "../src/ours";
import { DANA } from "../src/test";

// Coming in with a code (App 1.14 to 1.24). Apple, Google and Face ID ask on a real phone only.

test("a new account with a code, and the name for the counter", async ({ phone, given }) => {
  await phone.hasAppleAndGoogle();
  await phone.open("/you?ways=yes");
  await phone.press("Sign in or join");
  await expect(phone.title("Sign in or join")).toBeVisible();
  // For somebody with an Android phone Apple has no window.
  await expect(phone.button("Continue with Apple")).toHaveCount(phone.by(1, 0));
  await expect(phone.button("Continue with Google")).toBeVisible();
  await phone.see("1.14");
  await phone.press("Continue with email");
  await phone.type("Email", "not an email");
  await phone.press("Email me a code");
  await expect(phone.text("Type your email, like name@example.com.")).toBeVisible();
  await phone.type("Email", "ana@example.com");
  await phone.see("1.16");
  await phone.press("Email me a code");
  await expect(phone.title("Enter the code")).toBeVisible();
  await phone.see("1.17");

  const code = codeIn(await given.mail("ana@example.com", "sign_in_code"));
  const box = phone.page.getByLabel("Code");
  await box.fill(code === "111111" ? "222222" : "111111");
  await expect(phone.text("That code is not right. 4 tries left.")).toBeVisible();
  await phone.see("1.18");
  await box.fill(code);
  await expect(phone.title("What should the roaster call out?")).toBeVisible();
  await phone.see("1.20");
  await phone.type("Name", "Ana Lopez");
  await phone.press("Done");
  // Back to where they came from.
  await expect(phone.title("Ana Lopez")).toBeVisible();
});

test("a finger on the name of a field means the field", {
  annotation: only("the name of a field leads into it"),
}, async ({ phone }) => {
  await phone.open("/signin/email");
  const field = phone.page.getByLabel("Email", { exact: true });
  await field.blur();
  await expect(field).not.toBeFocused();
  await phone.text(/^Email$/).click();
  await expect(field).toBeFocused();
});

/** A phone that keeps passkeys, and somebody whose finger or face it knows. */
const withKeys = async (phone: Phone) => {
  await passkeyDevice(phone.page);
  await phone.page.addInitScript(() => Object.assign(window, { hasKeys: true }));
};

test("once with a code, and from then on with a look", { tag: ["@s3", "@s4"] }, async ({ phone, given }) => {
  await withKeys(phone);
  await phone.open("/you");
  await phone.press("Sign in or join");
  await expect(phone.button("Use a passkey")).toBeVisible();
  await phone.see("1.15");
  await phone.signInWithCode("ana@example.com", "Ana Lopez");
  await expect(phone.title(/^Next time,/)).toBeVisible();
  await phone.see("1.19");
  await phone.press("Save a passkey");
  await expect(phone.title("Ana Lopez")).toBeVisible();
  // Whoever did not do it hears of it.
  expect((await given.mail("ana@example.com", "passkey_added")).html).toContain("sign-everyone-out");

  await phone.press("Settings");
  await phone.press("Sign-in");
  await phone.press(/^Passkey/);
  await expect(phone.title("Passkeys")).toBeVisible();
  await expect(phone.button(phone.by(/^iPhone/, /^Android phone/))).toBeVisible();
  await phone.isSound();

  // Signed out on every device. The key is still on this phone, and a look at it is enough.
  await phone.page.context().clearCookies();
  await phone.clock({ minutes: 5 });
  await phone.open("/you");
  await phone.press("Sign in or join");
  await expect(phone.title("Sign in again")).toBeVisible();
  await phone.press("Use a passkey");
  await expect(phone.title("Ana Lopez")).toBeVisible();

  // The phone is lost: its key goes away. From now on it opens nothing.
  await phone.open("/passkeys");
  await phone.press(phone.by(/^iPhone/, /^Android phone/));
  await phone.press("Remove");
  await expect(phone.text("None yet.")).toBeVisible();
  await phone.page.context().clearCookies();
  await phone.clock({ minutes: 5 });
  await phone.open("/you");
  await phone.press("Sign in or join");
  await phone.press("Use a passkey");
  await expect(phone.text(/^We do not know this passkey anymore\./)).toBeVisible();
});

test("a passkey is offered once, and needs a new code after a while", { tag: ["@s42"] }, async ({
  phone,
  given,
}) => {
  await given.ask("signedIn", { email: DANA, name: "Dana Kim" });
  await withKeys(phone);
  await phone.open("/you");
  await phone.press("Sign in or join");
  await phone.signInWithCode(DANA);
  await phone.press("Not now");
  await expect(phone.title("Dana Kim")).toBeVisible();
  await phone.open("/passkeys");
  await expect(phone.text("None yet.")).toBeVisible();
  // She has been in here for longer than a day.
  await given.ask("oldSession", { email: DANA });
  await phone.press(phone.by("Save one on this iPhone", "Save one on this phone"));
  await expect(phone.text(/^You have been signed in here for a while\./)).toBeVisible();
  await phone.press("Email me a code");
  await expect(phone.title("Enter the code")).toBeVisible();
  await phone.page.getByLabel("Code").fill(codeIn(await given.mail(DANA, "sign_in_code")));
  // Nobody asks her a second time whether she wants one: she is on her way to it.
  await expect(phone.title("Passkeys")).toBeVisible();
  await phone.press(phone.by("Save one on this iPhone", "Save one on this phone"));
  await expect(phone.button(phone.by(/^iPhone/, /^Android phone/))).toBeVisible();
});

test("a code that is over after five tries, and a new one", async ({ phone, given }) => {
  await given.ask("signedIn", { email: DANA, name: "Dana Kim" });
  await phone.open("/orders");
  await expect(phone.text("Nothing ordered yet.")).toBeVisible();
  await phone.press("Sign in");
  await phone.press("Continue with email");
  await phone.type("Email", DANA);
  await phone.press("Email me a code");
  const right = codeIn(await given.mail(DANA, "sign_in_code"));
  const wrong = right === "111111" ? "222222" : "111111";
  for (const left of [4, 3, 2, 1]) {
    await phone.page.getByLabel("Code").fill(wrong);
    await expect(phone.text(new RegExp(`${left} (tries|try) left`))).toBeVisible();
    await phone.page.getByLabel("Code").fill("");
  }
  await phone.page.getByLabel("Code").fill(wrong);
  await expect(phone.title("That code no longer works")).toBeVisible();
  await phone.see("1.22");
  await phone.press("Send a new code");
  await expect(phone.title("Enter the code")).toBeVisible();
  const mails = await given.mails(DANA);
  await phone.page.getByLabel("Code").fill(codeIn(mails[0] as (typeof mails)[number]));
  await expect(phone.title("Orders")).toBeVisible();
});

test("signed out from another device", async ({ phone, given }) => {
  await given.ask("signedIn", { email: DANA, name: "Dana Kim" });
  await phone.open("/you");
  await phone.press("Sign in or join");
  await phone.signInWithCode(DANA);
  await expect(phone.title("Dana Kim")).toBeVisible();
  const { number } = await given.order({ lines: [{ coffee: "blue-door/ethiopia-guji-hambela" }] });
  const saved = () => phone.page.evaluate(() => localStorage.getItem("answers") ?? "");
  await phone.open("/orders");
  await expect(phone.button(/Pick up from Wed/)).toBeVisible();
  await expect.poll(saved).toContain(number);
  // She has signed out everywhere on her computer. Perhaps this phone is lost, so what it has seen of hers goes, too.
  await phone.page.context().clearCookies();
  await phone.clock({ minutes: 5 });
  await phone.open(`/order/${number}`);
  await expect(phone.text("Sign in to see this.")).toBeVisible();
  await expect.poll(saved).not.toMatch(new RegExp(`${number}|${DANA}`));
  await phone.open("/you");
  await phone.press("Sign in or join");
  await expect(phone.title("Sign in again")).toBeVisible();
  await phone.see("1.24");
  await phone.press("Email me a code");
  await expect(phone.title("Enter the code")).toBeVisible();
  await phone.page.getByLabel("Code").fill(codeIn(await given.mail(DANA, "sign_in_code")));
  await expect(phone.title("Dana Kim")).toBeVisible();
});

test("the address has an account, and Apple could not prove that it is theirs", async ({ phone }) => {
  await phone.open("/signin-known");
  await expect(phone.sheet("We know you already")).toBeVisible();
  await phone.see("1.23");
  await phone.press("Email me a code");
  await expect(phone.title("Your email")).toBeVisible();
});
