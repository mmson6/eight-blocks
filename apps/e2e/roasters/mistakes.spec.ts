import { AT, byAnother, coffeeId, expect, shopTablet, sixOrders, TEAM, test, workAs } from "../src/roasters";
import { GUJI } from "../src/shop";

// What somebody types wrong, and what has ended or was not finished, with the app for roasteries (docs/FLOWS.md, situations 60, 66, 71, 72, 85,
// 120, 121 and 132). It is the week of Tuesday, April 20, 2027.

const ON = "2027-04-20";
const DANA = { email: "dana@example.com", name: "Dana Kim" };

test("a weight that cannot be right is asked once more", { tag: ["@s85"] }, async ({
  phone,
  given,
  browser,
}) => {
  await sixOrders(given);
  await phone.clock({ to: AT.roast });
  const guji = await coffeeId(phone, browser, given, "Guji");
  await shopTablet(phone, browser, given, {
    place: "roaster",
    path: `/weigh?on=${ON}&coffee=${guji}&batch=1`,
  });
  await phone.press("It is weighed");
  // A tablet shows the next batch at once, with the same button.
  await phone.page.waitForURL((url) => !url.pathname.startsWith("/weigh"));
  await phone.open(`/weigh?on=${ON}&coffee=${guji}&batch=1`);
  // A finger beside the 3: it would have lost only a hundredth.
  for (const key of ["4", "Point", "9", "5"]) await phone.press(key);
  await phone.press("Save it");
  await expect(
    phone.text("It lost only 1.0%. Coffee usually loses more than a tenth. Is that right?"),
  ).toBeVisible();
  await phone.isSound();
  for (let i = 0; i < 3; i++) await phone.press("Delete");
  for (const key of ["Point", "3", "8"]) await phone.press(key);
  await phone.press("Save it");
  await phone.open(`/roast-coffee/${ON}/${guji}`);
  await expect(phone.text("5.00 lb in, 4.38 lb out")).toBeVisible();
});

test("a price without its point is asked once more", { tag: ["@s60"] }, async ({ phone, given, browser }) => {
  const guji = await coffeeId(phone, browser, given, "Guji");
  const cents = async () =>
    (
      await byAnother<{ sizes: { cents: number }[] }>(
        phone,
        browser,
        given,
        TEAM.ana,
        `GET /roaster/blue-door/coffees/${guji}`,
      )
    ).sizes[0]?.cents;
  await workAs(phone, "ana", `/price/${guji}`);
  await phone.type("Price in dollars", "2.30");
  await phone.press("Save $2.30");
  await expect(phone.text("That is $19.70 less than now. Is it right?")).toBeVisible();
  await phone.isSound();
  expect(await cents()).toBe(2200);
  await phone.type("Price in dollars", "30");
  await phone.press("Save $30.00");
  await expect(phone.text("That is $8.00 more than now. Is it right?")).toBeVisible();
  // It is the same button. Whoever taps twice in the same moment has not read the question.
  await phone.page.waitForTimeout(500);
  await phone.press("Yes, it costs $30.00");
  await expect(phone.text("Guji Hambela costs $30.00 now.")).toBeVisible();
  expect(await cents()).toBe(3000);
});

test("an invite that has ended: one tap asks for a new one", { tag: ["@s71"] }, async ({
  phone,
  given,
  browser,
}) => {
  const { url } = await byAnother<{ url: string }>(
    phone,
    browser,
    given,
    TEAM.ana,
    "POST /roaster/blue-door/team/invites",
    { email: "leo@bluedoorroasters.example", role: "staff" },
  );
  const link = url.split("/join/")[1] ?? "";
  await phone.page.context().clearCookies();
  await phone.clock({ days: 8 });
  await phone.open(`/start/invited?link=${encodeURIComponent(link)}`);
  await expect(phone.title("This invite has ended.")).toBeVisible();
  await phone.isSound();
  await phone.press("Ask for a new one");
  await expect(phone.title("They know it now.")).toBeVisible();
  await phone.isSound();
  const mail = await given.mail(TEAM.ana.email, "invite_wanted");
  expect(mail.subject).toContain("leo@bluedoorroasters.example");
  await workAs(phone, "ana", "/notices");
  await expect(phone.text(/leo@bluedoorroasters\.example/)).toBeVisible();
});

test("no label is left behind an old notice", { tag: ["@s132"] }, async ({ phone, given }) => {
  await sixOrders(given);
  await workAs(phone, "jamie", "/labels?numbers=EB-9999");
  await expect(phone.title("No label is left.")).toBeVisible();
  await phone.isSound();
  await phone.press("To the boxes");
  await expect(phone.title("No label is left.")).toBeHidden();
});

test("closed on a day on which they wanted to roast", { tag: ["@s66"] }, async ({ phone, given }) => {
  await sixOrders(given);
  await workAs(phone, "ana", `/other-hours?day=${ON}&as=closed`);
  await expect(phone.text("You wanted to roast on this day")).toBeVisible();
  await phone.isSound();
  await phone.press(/^You wanted to roast on this day/);
  await expect(phone.sheet("Not on Tuesday?")).toBeVisible();
});

test("open on a day on which the shop is closed anyway: both hours are said", { tag: ["@s66"] }, async ({
  phone,
  given,
}) => {
  await given.order({ lines: [{ coffee: "blue-door/ethiopia-guji-hambela" }] });
  await workAs(phone, "ana", "/other-hours?day=2027-04-26");
  await expect(phone.text("Usually closed")).toBeVisible();
  await expect(phone.text(/you open at$/)).toBeVisible();
  await expect(phone.text(/you close at$/)).toBeVisible();
  await phone.isSound();
  // It closes after it has opened, so the last step before that is off.
  for (let i = 0; i < 20; i++) {
    const earlier = phone.page.getByRole("button", { name: "Earlier", exact: true }).last();
    if ((await earlier.getAttribute("aria-disabled")) === "true") break;
    await earlier.click();
  }
  await expect(phone.button(/^Open .* until 8:30 am$/)).toBeVisible();
  await phone.press(/^Open .* until 8:30 am$/);
  await expect(phone.text("It stands on your page.")).toBeVisible();
  // Whoever opens it again reads what was said, and can say "Closed" after all.
  await phone.open("/other-hours?day=2027-04-26");
  await expect(phone.button(/^Open .* until 8:30 am$/)).toBeVisible();
  await phone.pick("Closed");
  await phone.press(/^Closed /);
  await expect(phone.text("It stands on your page.")).toBeVisible();
});

test("called away from a sheet: the words stay, and the first page leads back to them", {
  tag: ["@s72"],
}, async ({ phone, given }) => {
  const n = await sixOrders(given);
  await workAs(phone, "ana", `/cannot-make?number=${n.Dana}`);
  await phone.pick("The green coffee is late");
  await phone.type("A few words of yours", "The ship is late.");
  // It is written down a moment later, so that nobody types against the memory of the phone.
  await phone.page.clock.runFor(1000);
  await phone.open("/");
  await expect(phone.text(`Nobody has been asked about ${n.Dana} yet`)).toBeVisible();
  await phone.press(/^Go on where you were/);
  await expect(phone.page.getByLabel("A few words of yours").last()).toHaveValue("The ship is late.");
});

test("the money went back, and the bag is sold to somebody else, with a sticker without a name", {
  tag: ["@s121"],
}, async ({ phone, given, browser }) => {
  const n = await sixOrders(given);
  const dana = n.Dana ?? "";
  await given.until(dana, "ready");
  await phone.clock({ to: AT.counter });
  const asDana = (what: `POST /${string}`, data: object) =>
    byAnother(phone, browser, given, DANA, what, data);
  await asDana(`POST /shop/orders/${dana}/reports`, {
    kind: "shop_closed",
    items: [],
    answers: {},
    wants: null,
    text: null,
    photo: null,
  });
  await asDana(`POST /shop/orders/${dana}/choice`, { option: "refund" });
  await workAs(phone, "jamie", `/order/${dana}`);
  await expect(phone.title(/^Take Dana’s bag off the shelf/)).toBeVisible();
  await phone.isSound();
  await phone.press(/^Print a sticker without a name/);
  await expect(phone.button("Print 1 sticker")).toBeVisible();
  // What stands on the one for a customer: that it is paid, and the number of the order.
  await expect(phone.page.getByText("Paid", { exact: true }).filter({ visible: true })).toHaveCount(0);
  await phone.isSound();
});

test("an insult in the place of a name: the number of the order stands there", { tag: ["@s120"] }, async ({
  phone,
  given,
}) => {
  const rude = { email: "max@example.com", name: "Your Mother" };
  const { number } = await given.order({ ...rude, lines: [{ coffee: GUJI }] });
  await workAs(phone, "jamie", `/order/${number}`);
  await expect(phone.title("Your Mother")).toBeVisible();
  await phone.press(/^Hide this name/);
  await phone.press("Hide it");
  await expect(phone.text(`${number} stands there now.`)).toBeVisible();
  await expect(phone.title(number)).toBeVisible();
  await expect(phone.page.getByText(/Your M/).filter({ visible: true })).toHaveCount(0);
  await phone.isSound();
});
