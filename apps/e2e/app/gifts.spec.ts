import { expect, test } from "../src/app";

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

test("a surprise: they know the address", async ({ phone }) => {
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
