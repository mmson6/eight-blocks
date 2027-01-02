import { expect, test } from "../src/app";
import { only } from "../src/lists";
import { DANA } from "../src/test";

// Help, a person behind it, and the policies (App 8.24 to 8.31 and 8.38).

test("a question has an answer, and if not, a person", async ({ phone, given }) => {
  await phone.signIn();
  await given.order({ lines: [{ coffee: "blue-door/ethiopia-guji-hambela" }] });
  await phone.open("/help");
  await expect(phone.text("Do I need a code?")).toBeVisible();
  await phone.see("8.24");
  await phone.press("When is coffee at its best?");
  await phone.see("8.25");
  await phone.press("No");
  await expect(phone.title("Write to us")).toBeVisible();
  await phone.type("Your message", "Is this one good for espresso?");
  await phone.see("8.26");
  await phone.press("Send");
  await expect(phone.title("We have it")).toBeVisible();
  await phone.see("8.27");

  // One of us answers, and it stands in the app.
  await given.ask("weAnswer", { email: DANA, body: "Yes. Let it rest for ten days first." });
  await phone.clock({ minutes: 1 });
  await phone.open("/help");
  await phone.press(/^We answered/);
  await expect(phone.text("Yes. Let it rest for ten days first.")).toBeVisible();
  await phone.see("8.38");
  await phone.type("Your message", "Thank you!");
  await phone.press("Send");
  await expect(phone.text("Thank you!")).toBeVisible();
});

test("somebody without an account writes, too", {
  annotation: only("a message of somebody who is not signed in"),
}, async ({ phone }) => {
  await phone.open("/contact");
  await phone.type("Your message", "Do you ship to Wisconsin?");
  await phone.press("Send");
  await expect(phone.text("Type your email, so we can answer.")).toBeVisible();
  await phone.type("Email", "sam@example.com");
  await phone.press("Send");
  await expect(phone.title("We have it")).toBeVisible();
});

test("the policies in the words of the website, and what others have written", async ({ phone }) => {
  await phone.open("/legal");
  await phone.see("8.29");
  await phone.press("Refunds");
  await expect(phone.text("You cancel before the order-by time")).toBeVisible();
  await phone.see("8.28");
  await phone.open("/legal/shipping-and-pickup");
  await expect(phone.text("If you miss it")).toBeVisible();
  await phone.see("8.30");
  await phone.open("/legal/privacy");
  await expect(phone.text("Who we are")).toBeVisible();
  await phone.open("/licenses");
  await phone.press(/^expo Expo/);
  await expect(phone.title("License")).toBeVisible();
  await phone.open("/for-roasters");
  await expect(phone.title("Your regulars cost you nothing.")).toBeVisible();
  await phone.see("8.31");
});
