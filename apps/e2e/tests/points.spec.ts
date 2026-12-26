import { workAsUs } from "../src/ours";
import { GUJI, press, title } from "../src/shop";
import { addToBag, fillCard, GUJI as GUJI_PAGE, payButton } from "../src/shopping";
import { DANA, expect, test } from "../src/test";

// Points on the pages: where they stand, paying with them, and what we decide about them (Web 12.1, 12.2, 5.52, 10.14, 10.20).

test("points: on the way, used at the checkout, and back when the order is cancelled", {
  tag: "@s14",
}, async ({ page, given, stand, see, seeMail }) => {
  await given.signedIn(page.context(), stand.url, { email: DANA, name: "Dana Kim" });
  await page.goto("/account/points");
  await expect(page.getByText("You get 1P for each dollar of coffee.")).toBeVisible();
  await see("12.1");

  const first = await given.order({ lines: [{ coffee: GUJI }] });
  await given.ask("points", { email: DANA, points: 184 });
  await page.goto("/account");
  await page
    .getByRole("link", { name: /^Points/ })
    .filter({ visible: true })
    .click();
  await expect(title(page)).toHaveText("Your points");
  await expect(page.getByText("184P, $3.68")).toBeVisible();
  await expect(page.getByText("On the way, yours when you have the coffee")).toBeVisible();
  await expect(page.getByText("+19P")).toBeVisible();
  await see("12.1");
  await given.until(first.number, "handed_over");
  await given.clock({ minutes: 11 });
  await page.reload();
  await expect(page.getByText("203P, $4.06")).toBeVisible();

  await addToBag(page, GUJI_PAGE);
  await page.getByRole("link", { name: "Check out" }).filter({ visible: true }).first().click();
  const use = page.getByRole("switch", { name: /^Use 203P/ }).filter({ visible: true });
  await expect(use).not.toBeChecked();
  await expect(payButton(page)).toHaveText("Pay $22.33");
  await use.click();
  await expect(payButton(page)).toHaveText("Pay $18.27");
  await expect(page.getByText("Points, 203P").filter({ visible: true })).toBeVisible();
  await expect(page.getByText("You earn 17P, $0.34 on this order.").filter({ visible: true })).toBeVisible();
  await see("12.2");
  await fillCard(page, "4242424242426411");
  await payButton(page).click();
  await expect(title(page)).toContainText("Thanks, Dana.");
  const receipt = (await given.mails(DANA)).find((m) => m.template === "receipt");
  expect(receipt?.text).toContain("Points, 203P");

  await page.goto("/account/points");
  await expect(page.getByText("0P", { exact: true })).toBeVisible();
  await expect(page.getByText("Used at checkout")).toBeVisible();

  await page.goto("/orders");
  await page
    .getByRole("link", { name: /^View / })
    .first()
    .click();
  await expect(page.getByText("Points, 203P")).toBeVisible();
  await press(page, "Cancel");
  const sheet = page.getByRole("dialog", { name: "Cancel this order?" });
  await expect(sheet.getByText("Back to your points")).toBeVisible();
  await expect(sheet.getByText("203P")).toBeVisible();
  await press(page, "Cancel and refund $18.27");
  await expect(title(page)).toHaveText("$18.27 is on its way back");
  expect((await seeMail("5.16", DANA, "order_cancelled")).text).toContain(
    "The 203P you used are back already.",
  );
  await page.goto("/account/points");
  await expect(page.getByText("203P, $4.06")).toBeVisible();
  await expect(page.getByText("Back again, Blue Door Roasters")).toBeVisible();
});

test("points run out a year after the last order, and an email says so in time", { tag: "@s14" }, async ({
  page,
  given,
  stand,
  seeMail,
}) => {
  await given.signedIn(page.context(), stand.url, { email: DANA, name: "Dana Kim" });
  await given.ask("points", { email: DANA, points: 184 });
  await given.clock({ to: "2028-03-20T18:00:00Z" });
  const mail = await seeMail("5.52", DANA, "points_end");
  expect(mail.subject).toBe("184 points run out on Apr 15");
  await given.signedIn(page.context(), stand.url, { email: DANA, name: "Dana Kim" });
  await page.goto("/account/points");
  await expect(page.getByText("They run out on Apr 15")).toBeVisible();
  // Nobody has to have them: the email itself stops them.
  const stop = /https?:\/\/[^"\s]*?(\/stop\/[^"\s]+)/.exec(mail.html)?.[1] ?? "";
  await page.goto(stop);
  await press(page, /^Stop/);
  await expect(title(page)).toHaveText("Done. No more emails about points");
});

test("what a point is worth: better at once, worse after a letter and thirty days", { tag: "@s99" }, async ({
  page,
  given,
  stand,
  see,
}) => {
  await given.signedIn(page.context(), stand.url, { email: DANA, name: "Dana Kim" });
  await given.ask("points", { email: DANA, points: 200 });
  await workAsUs(page, given, stand.url, "/discounts");
  await expect(page.getByText(/^1 point for each dollar of coffee, 50 are worth \$1/)).toBeVisible();
  const points = page.getByRole("region", { name: "Points" });
  await points.getByLabel("Points worth $1").selectOption("100");
  await expect(points.getByText(/1 person with points hears it today/)).toBeVisible();
  await see("10.14");
  await points.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("From May 15 it is different")).toBeVisible();
  expect((await given.mail(DANA, "points_change")).text).toContain("$2.00");
  await points.getByRole("button", { name: "Take it back" }).click();
  const sheet = page.getByRole("dialog", { name: "The rules stay as they are" });
  await sheet.getByLabel("Why").fill("It would cost more trust than it saves");
  await sheet.getByRole("button", { name: "Take it back" }).click();
  await expect(page.getByText("From May 15 it is different")).toBeHidden();
  await given.mail(DANA, "points_stay");

  // Two for a dollar takes nothing away from anybody.
  await points.getByLabel("Points per $1 spent").fill("2");
  await points.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText(/^2 points for each dollar of coffee, 50 are worth \$1/)).toBeVisible();
});

test("one of us gives points, and says why", async ({ page, given, stand, see }) => {
  const dana = await given.signedIn(page.context(), stand.url, { email: DANA, name: "Dana Kim" });
  await workAsUs(page, given, stand.url, `/customers/${dana.id}`);
  await press(page, "Give points");
  const sheet = page.getByRole("dialog");
  await expect(sheet.getByText("They have 0 now.")).toBeVisible();
  await sheet.getByLabel("Points").fill("-50");
  await sheet.getByLabel("Why").fill("A first try");
  await sheet.getByRole("button", { name: "Save" }).click();
  await expect(sheet.getByRole("alert")).toBeVisible();
  await see("10.20");
  await sheet.getByLabel("Points").fill("150");
  await sheet.getByLabel("Why").fill("Her box was late twice");
  await sheet.getByRole("button", { name: "Save" }).click();
  await expect(sheet).toBeHidden();
  await expect(page.getByText(/150P/).first()).toBeVisible();
  await page.goto("/admin/staff");
  await expect(
    page
      .getByText(/Her box was late twice/)
      .filter({ visible: true })
      .first(),
  ).toBeVisible();
});
