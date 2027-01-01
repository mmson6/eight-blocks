import { expect, test } from "../src/app";
import { only } from "../src/lists";

// A coffee for somebody else (App 8.10, 8.11).

test("a gift: the friend says where it goes", async ({ phone, given }) => {
  await phone.signIn();
  await phone.open("/gift");
  await expect(phone.title("Send a gift")).toBeVisible();
  await phone.type("To", "Min Park");
  await phone.pick("Let Min say");
  await phone.type("Their email", "min@example.com");
  await phone.see("8.10");
  await phone.press(/^Continue/);
  await expect(phone.title("Your note")).toBeVisible();
  await phone.page.getByLabel("Your note").last().fill("For your new kitchen. Enjoy!");
  await phone.see("8.11");
  await phone.press(/^Pay with/);
  await phone.card("4242424242426411");
  await phone.press(/^Pay \$/);
  await expect(phone.title("We wrote to Min.")).toBeVisible();
  await given.mail("min@example.com", "gift_ask");
});

test("a surprise: they know the address", {
  annotation: only("a gift whose giver types the address is paid"),
}, async ({ phone }) => {
  await phone.signIn();
  await phone.open("/gift?shop=blue-door&coffee=ethiopia-guji-hambela");
  await expect(phone.title("Send a gift")).toBeVisible();
  await phone.type("To", "Joon Lee");
  await phone.pick("I know the address");
  await phone.type("Street", "1500 N Wells St");
  await phone.type("Apartment", "Apt 4");
  await phone.type("City", "Chicago");
  await phone.type("State", "IL");
  await phone.type("ZIP", "60610");
  await phone.press(/^Grind/);
  await phone.page.getByRole("menuitemradio").nth(1).click();
  await phone.press(/^Continue/);
  await phone.press(/^Pay with/);
  await phone.card("4242424242426411");
  await phone.press(/^Pay \$/);
  await expect(phone.title("You are in the next roast.")).toBeVisible();
});

test("USPS asks about the address of a gift: back to where it was typed, and it never becomes their own", {
  annotation: only("the address of a friend does not stand in their own order"),
}, async ({ phone }) => {
  // A guest, with a coffee for themselves in the bag that comes in a box.
  await phone.open("/coffee/cedar-and-sons/colombia-pink-bourbon");
  await phone.press(/^Add, /);
  await phone.open("/bag");
  await phone.press(/Cedar & Sons, /);
  await phone.pick(/^Ship home/);
  await phone.press("Continue");

  await phone.open("/gift?shop=blue-door&coffee=ethiopia-guji-hambela");
  await phone.type("To", "Joon Lee");
  await phone.pick("I know the address");
  await phone.type("Street", "2718 W Palmer St");
  await phone.type("City", "Chicago");
  await phone.type("State", "IL");
  await phone.type("ZIP", "60647");
  await phone.press(/^Continue/);
  await phone.type("Your name", "Dana Kim");
  await phone.type("Your email", "dana@example.com");
  await phone.press("Continue to payment");
  await phone.card("4242424242426411");
  await expect(phone.sheet("Is something missing?")).toBeVisible();
  await phone.press("Add the apartment");
  await expect(phone.title("Send a gift")).toBeVisible();
  await expect(phone.page.getByLabel("Street", { exact: true }).last()).toHaveValue("2718 W Palmer St");

  // They leave it for later and pay for their own. All of it in the same app, without a new start.
  await phone.press("Back");
  await expect(phone.title("You")).toBeVisible();
  await phone.press("Close");
  await phone.tab("Shop");
  await phone.press(/^Bag/);
  await phone.press("Check out");
  await expect(phone.title("Check out")).toBeVisible();
  await expect(phone.button(/^Where to ship/)).toBeVisible();
  await expect(phone.text(/Palmer/)).toHaveCount(0);
});
