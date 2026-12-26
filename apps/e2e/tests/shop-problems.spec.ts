import { CEDAR, open, PINK, press, title, workAs } from "../src/shop";
import { DANA, expect, test } from "../src/test";

// Problems from the side of the shop (Web group 14, 7.13, 7.15).

const dana = { email: DANA, name: "Dana Kim", lines: [{ coffee: PINK }] };

test.beforeEach(async ({ given }) => {
  // Two reports of customers: one is solved already, one only the shop can answer.
  const first = await given.order(dana);
  await given.until(first.number, "handed_over");
  await given.ask("report", { number: first.number, kind: "missing_bag", wants: "new_bag" });
  const second = await given.order({ ...dana, email: "ana.v@example.com", name: "Ana Vega" });
  await given.until(second.number, "handed_over");
  await given.ask("report", {
    number: second.number,
    kind: "given_to_someone_else",
    note: "I was not there on Saturday.",
  });
});

test("a question that only the shop can answer", { tag: "@s73" }, async ({
  page,
  given,
  stand,
  see,
  seeMail,
}) => {
  await seeMail("5.57", "theo@cedarandsons.example", "shop_question");
  await workAs(page, given, stand.url, "theo", "/problems");
  await expect(title(page)).toHaveText("One problem needs you");
  await see("14.1");
  await open(page, "Answer");
  await expect(title(page)).toHaveText("Who picked up Ana’s bag?");
  await expect(page.getByText("I was not there on Saturday.")).toBeVisible();
  await see("14.2");
  await press(page, "Send");
  await expect(page.getByText("Choose one of the three.")).toBeVisible();
  await page.getByRole("radio", { name: /^We mixed them up/ }).check();
  await press(page, "Send");
  await expect(title(page)).toHaveText("Somebody else picked it up");
  await expect(page.getByText("We already solved it for the customer")).toBeVisible();
  await page.goto(`${CEDAR}/problems`);
  await expect(title(page)).toHaveText("Nothing waits for you");
});

test("solved for the customer; the shop agrees or disagrees", { tag: ["@s72", "@s74"] }, async ({
  page,
  given,
  stand,
  see,
}) => {
  await workAs(page, given, stand.url, "theo", "/problems");
  await page
    .getByRole("link", { name: "Open: A bag was missing, Dana K." })
    .filter({ visible: true })
    .click();
  await expect(title(page)).toHaveText("A bag was missing");
  await expect(page.getByText("We already solved it for the customer")).toBeVisible();
  await expect(page.getByText("Disagree by")).toBeVisible();
  await see("7.13");
  await open(page, "I disagree");
  await expect(title(page)).toHaveText("Disagree with a decision");
  await press(page, "Send");
  await expect(page.getByText("Tell us what happened, in a sentence or two.")).toBeVisible();
  await page.getByLabel("What happened?").fill("Two bags were in the box. We have a photo of it.");
  await see("7.15");
  await press(page, "Send");
  await expect(page.getByText("You disagreed", { exact: true })).toBeVisible();
});

test("one of their own, and what the pattern says", { tag: "@s76" }, async ({ page, given, stand, see }) => {
  await workAs(page, given, stand.url, "theo", "/problems");
  await press(page, "Add one from your own shop");
  await page.getByLabel("Where").selectOption("website");
  await page.getByLabel("What", { exact: true }).selectOption("torn_bag");
  await page.getByRole("radio", { name: "Money back" }).check();
  await page.getByLabel(/What did it cost you/).fill("6.50");
  await see("14.6");
  await press(page, "Save");
  await expect(page.getByText("Bag leaked or torn").filter({ visible: true })).toBeVisible();
  await open(page, "See the pattern");
  await expect(page.getByRole("heading", { name: "What people taste" })).toBeVisible();
  await expect(page.getByText("3 problems since")).toBeVisible();
  await press(page, "Table");
  await expect(page.getByRole("table", { name: "Problems in 100 orders" })).toBeVisible();
  await see("14.5");
});

test("a whole roast is stopped", { tag: "@s75" }, async ({ page, given, stand, see, seeMail }) => {
  await workAs(page, given, stand.url, "theo", "/problems/stop");
  await expect(title(page)).toHaveText("Stop a batch");
  await expect(page.getByText("2 bags, 2 people")).toBeVisible();
  await see("14.3");
  await press(page, "Stop it and tell 2 people");
  await expect(title(page)).toHaveText("2 people told");
  await seeMail("5.73", DANA, "batch_not_right");
  await page.getByRole("checkbox", { name: /Take the bags off the shelf/ }).check();
  await expect(page.getByText(/^Theo, /)).toBeVisible();
  await page.getByRole("checkbox", { name: /Write down what happened/ }).click();
  await page.getByLabel("In a few words").fill("The second batch ran too long.");
  await press(page, "Save");
  await expect(page.getByText(/The second batch ran too long/)).toBeVisible();
  await see("14.4");
  await press(page, "This coffee is fine again");
  await expect(page.getByText("This coffee is on sale again")).toBeVisible();
});
