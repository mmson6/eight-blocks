import { AT, byAnother, COFFEE, expect, TEAM, test, workAs } from "../src/roasters";

// A Saturday before Christmas: ninety people with a hundred and more bags, a dozen coffees in forty batches, two people with the same name, one
// whose name nobody at the counter can read, and one whose name does not fit on a line. No list may stop, and no name may be cut.

const ON = "2027-04-20";
const PEOPLE = 90;
const FIRST = [
  "Ana",
  "Ben",
  "Chloe",
  "Dan",
  "Eli",
  "Fay",
  "Gus",
  "Hana",
  "Ivy",
  "Jo",
  "Kai",
  "Lea",
  "Max",
  "Nia",
  "Omar",
];
const LAST = ["Adler", "Brooks", "Castillo", "Diaz", "Evans", "Fischer"];
const LONG = "Maximiliana Featherstonehaugh-Montgomery";
/** Korean letters. The counter reads the other name. */
const KOREAN = "김민서";

/** Everybody has another first and last name, except for the last two. */
const nameOf = (i: number): string =>
  i === PEOPLE - 1
    ? "Ana Adler"
    : i === PEOPLE - 2
      ? KOREAN
      : i === PEOPLE - 3
        ? LONG
        : `${FIRST[i % FIRST.length]} ${LAST[Math.floor(i / FIRST.length)]}`;

test("a Saturday before Christmas", { tag: ["@s65", "@s113"] }, async ({ phone, given, browser }) => {
  test.setTimeout(300_000);
  // On other days sixty bags fill the roast.
  await given.ask("change", { table: "roast", where: { max_bags: 60 }, set: { max_bags: null } });
  for (let i = 0; i < PEOPLE; i++)
    await given.order({
      email: `person${i}@example.com`,
      name: nameOf(i),
      lines: [{ coffee: i % 2 === 0 ? COFFEE.guji : COFFEE.rwanda, quantity: i < 10 ? 2 : 1 }],
    });
  await phone.clock({ to: AT.roast });

  // Bags of their own, in every coffee that they have and in six new ones.
  const shop = "/roaster/blue-door";
  const ana = <T>(what: Parameters<typeof byAnother>[4], data?: object) =>
    byAnother<T>(phone, browser, given, TEAM.ana, what, data);
  const { days: rhythm } = await ana<{ days: { id: string }[] }>(`GET ${shop}/roast-days`);
  const days = rhythm.map((d) => d.id);
  for (const name of [
    "Kenya Nyeri",
    "Peru Cajamarca",
    "Mexico Chiapas",
    "Burundi Kayanza",
    "Sumatra Gayo",
    "Panama Boquete",
  ])
    await ana(`POST ${shop}/coffees`, { name, taste: "fruity_bright", cents: 2100, days, publish: true });
  interface Plan {
    readonly id: string;
    readonly coffees: { id: string; batches: { count: number } | null }[];
    readonly addable: { id: string }[];
  }
  const before = await ana<Plan>(`GET ${shop}/roasts/${ON}`);
  for (const c of [...before.coffees, ...before.addable])
    await ana(`PUT ${shop}/roasts/${before.id}/extra`, { product: c.id, website: 32_000 });
  const plan = await ana<Plan>(`GET ${shop}/roasts/${ON}`);
  const batches = plan.coffees.reduce((n, c) => n + (c.batches?.count ?? 0), 0);
  expect(plan.coffees.length).toBeGreaterThanOrEqual(12);
  expect(batches).toBeGreaterThanOrEqual(30);

  await workAs(phone, "ana", "/");
  await expect(phone.text(new RegExp(`${batches} batches`)).first()).toBeVisible();
  await phone.isSound();
  await phone.open(`/roast?on=${ON}`);
  await expect(phone.text("batches done")).toBeVisible();
  await phone.isSound();
  await phone.open(`/all-roasted?on=${ON}`);
  await phone.press("Yes, all of it");
  await phone.open(`/pack/${ON}`);
  await expect(phone.text("of 100 bags")).toBeVisible();
  await phone.isSound();

  // The next morning everything goes on the shelf at once.
  await phone.clock({ to: AT.morning });
  await phone.open("/shelf-ready");
  await phone.isSound();
  await phone.press("All of them are here");
  await phone.press(/^Tell \d+ people it is ready$/);
  await phone.clock({ to: AT.counter });
  await phone.open("/orders");
  await expect(phone.text(/^On the shelf, A to Z$/)).toBeVisible();
  await phone.isSound();
  const letters = phone.page.getByTestId("letters").filter({ visible: true });
  await expect(letters).toBeVisible();

  await expect(phone.button(new RegExp(`^${KOREAN}`))).toHaveCount(1);

  // A name that is longer than the screen, on its card and on the page with the button.
  if (phone.isTablet) await phone.type("Find a name", "Maximi");
  else {
    await phone.open("/find");
    await phone.type("A name, or a number", "Maximi");
  }
  await phone.press(/^Maximiliana F\./);
  await expect(phone.text("Paid. Nothing to collect.")).toBeVisible();
  await phone.isSound();
  await phone.press("Hand over");
  await expect(phone.text("Maximiliana has the coffee.")).toBeVisible();

  // Seven people are called Ana, and two of them even have the same last name.
  await phone.open("/which-one/Ana");
  await expect(phone.title(/^Which Ana\?$/)).toBeVisible();
  await expect(
    phone.text(/^Seven people named Ana have a bag here\. Two of them have the same name/),
  ).toBeVisible();
  await expect(phone.button("Type the four numbers")).toBeVisible();
  await phone.isSound();

  // Before closing: all bags that should still be there.
  await phone.clock({ to: "2027-04-21T19:50:00Z" });
  await phone.open("/closing");
  await expect(phone.text(/bags/).first()).toBeVisible();
  await phone.isSound();
});
