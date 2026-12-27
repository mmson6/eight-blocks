import {
  askForCopy,
  getCoffee,
  getTaste,
  home,
  openCopy,
  saveTaste,
  setTasteFromOrders,
  type TasteAnswers,
  tasteMatches,
} from "@eightblocks/contracts";
import { sql } from "kysely";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { adminUrl, type Browser, type StageForTest, startStage } from "./harness";

// Three questions, and what the first page makes of them (Web 12.3 to 12.5), over HTTP and on a real database. Today is
// Thursday, April 15, 2027, 9:12 am.

const GUJI = "blue-door/ethiopia-guji-hambela";
const PINK = "cedar-and-sons/colombia-pink-bourbon";
const NOBODY_KNOWS: TasteAnswers = { brew: null, family: null, bagLastsDays: null };
const FRUITY: TasteAnswers = { brew: "pour_over", family: "fruity_bright", bagLastsDays: 14 };

describe.skipIf(!adminUrl)("taste", () => {
  let stage: StageForTest;
  beforeEach(async () => {
    stage = await startStage();
  });
  afterEach(async () => {
    expect(stage.problems).toEqual([]);
    await stage.close();
  });
  const say = (b: Browser, answers: TasteAnswers) => b.call(saveTaste, { body: answers });
  const first = (b: Browser) => b.call(home, { query: {} });
  /** Bought, roasted, and in their hands. */
  const has = async (email: string, coffee: string, quantity = 1) => {
    const { number } = await stage.given.order({ email, lines: [{ coffee, quantity }] });
    await stage.given.until({ number, status: "handed_over" });
    return number;
  };
  const coffeeOf = async (coffee: string) => {
    const [shop = "", slug = ""] = coffee.split("/");
    return stage.world.db
      .selectFrom("product as p")
      .innerJoin("roastery as r", "r.id", "p.roastery_id")
      .select(["p.id", "p.flavor_family", "r.id as shop"])
      .where("r.slug", "=", shop)
      .where("p.slug", "=", slug)
      .executeTakeFirstOrThrow();
  };

  it("is three answers that somebody can change and take back", async () => {
    const { browser } = await stage.customer();
    expect(await browser.call(getTaste, {})).toMatchObject({
      answers: NOBODY_KNOWS,
      fromOrders: true,
      bags: 0,
      taste: null,
    });
    expect((await first(browser)).taste).toBeNull();
    await say(browser, FRUITY);
    expect(await browser.call(getTaste, {})).toMatchObject({
      answers: FRUITY,
      likes: { fruity_bright: 1, chocolate_nutty: 0, bold_dark: 0 },
      taste: { family: "fruity_bright", from: "answers" },
    });
    const { taste } = await first(browser);
    expect(taste).toMatchObject({ family: "fruity_bright", from: "answers" });
    expect(taste?.coffees.length).toBeGreaterThan(1);
    expect(new Set(taste?.coffees.map((c) => c.taste))).toEqual(new Set(["fruity_bright"]));

    await say(browser, { ...FRUITY, family: "bold_dark", brew: null });
    expect((await browser.call(getTaste, {})).answers).toEqual({
      brew: null,
      family: "bold_dark",
      bagLastsDays: 14,
    });
    await say(browser, NOBODY_KNOWS);
    const { rows } = await sql`select 1 from taste_profile`.execute(stage.world.db);
    expect(rows).toEqual([]);
  });

  it("listens to what somebody buys, unless they say no", async () => {
    const { email, browser } = await stage.customer();
    await say(browser, { ...FRUITY, family: "bold_dark" });
    expect((await coffeeOf(PINK)).flavor_family).toBe("fruity_bright");
    await has(email, PINK, 4);
    expect(await browser.call(getTaste, {})).toMatchObject({
      bags: 4,
      taste: { family: "fruity_bright", from: "orders" },
    });
    expect((await first(browser)).taste?.family).toBe("fruity_bright");
    await browser.call(setTasteFromOrders, { body: { on: false } });
    expect(await browser.call(getTaste, {})).toMatchObject({
      fromOrders: false,
      bags: 0,
      taste: { family: "bold_dark", from: "answers" },
    });
    await browser.call(setTasteFromOrders, { body: { on: true } });
    expect((await browser.call(getTaste, {})).bags).toBe(4);
  });

  it("finds three matches for anybody, each from another roaster", async () => {
    const query = { market: "chicago" };
    const visitor = stage.browser();
    const fruity = await visitor.call(tasteMatches, { query: { ...query, family: "fruity_bright" } });
    expect(new Set(fruity.coffees.map((c) => c.taste))).toEqual(new Set(["fruity_bright"]));
    expect(new Set(fruity.coffees.map((c) => c.shop.slug)).size).toBe(fruity.coffees.length);
    expect(fruity.total).toBeGreaterThanOrEqual(fruity.coffees.length);
    const all = await visitor.call(tasteMatches, { query });
    expect(all.total).toBeGreaterThan(fruity.total);
  });

  it("shows the recipe for how they make coffee first", async () => {
    const { browser } = await stage.customer();
    const params = { shop: "blue-door", coffee: "ethiopia-guji-hambela" };
    const { id } = await coffeeOf(GUJI);
    await sql`insert into brew_recipe (product_id, method, coffee_g, water_g, grind) values
      (${id}, 'espresso', 18, 36, 'fine'), (${id}, 'cold_brew', 80, 1000, 'coarse')`.execute(stage.world.db);
    const methods = async (b: Browser) =>
      (await b.call(getCoffee, { params, query: {} })).brews.map((x) => x.method);
    expect(await methods(stage.browser())).toEqual(["v60", "espresso", "cold_brew"]);
    await say(browser, { ...FRUITY, brew: "cold_brew" });
    expect(await methods(browser)).toEqual(["cold_brew", "v60", "espresso"]);
    // Nobody wrote down how to do it in a French press.
    await say(browser, { ...FRUITY, brew: "french_press" });
    expect(await methods(browser)).toEqual(["v60", "espresso", "cold_brew"]);
  });

  it("says when the coffee at home runs out, while there is time to do something", async () => {
    const { email, browser } = await stage.customer();
    await say(browser, { ...FRUITY, bagLastsDays: 7 });
    // Roasted on Tuesday, April 20, and picked up on the 21st: gone on the 28th.
    await has(email, GUJI);
    expect((await first(browser)).runsOut).toBeNull();
    await stage.given.clock({ to: "2027-04-25T15:00:00Z" });
    expect((await first(browser)).runsOut).toMatchObject({
      name: "Ethiopia Guji Hambela",
      on: "2027-04-28",
      same: true,
      get: "pickup",
      coffee: { slug: "ethiopia-guji-hambela", shop: { slug: "blue-door" }, roast: { on: "2027-04-27" } },
    });
    // Something is on its way: no reason to worry anybody.
    await stage.given.order({ email, lines: [{ coffee: PINK }] });
    expect((await first(browser)).runsOut).toBeNull();
  });

  it("offers another one they know when the same does not come in time", async () => {
    const { email, browser } = await stage.customer();
    await say(browser, { ...FRUITY, bagLastsDays: 7 });
    await has(email, GUJI);
    await has(email, PINK);
    await stage.given.clock({ to: "2027-05-03T15:00:00Z" });
    // Cedar & Sons roasts on Friday, and the last cup is on Wednesday. Blue Door roasts tomorrow.
    expect((await first(browser)).runsOut).toMatchObject({
      name: "Colombia Pink Bourbon",
      on: "2027-05-05",
      same: false,
      coffee: { slug: "ethiopia-guji-hambela", roast: { on: "2027-05-04" } },
    });
    // They would not buy that one again, so it is no help.
    const { id, shop } = await coffeeOf(GUJI);
    await sql`insert into taste_answer (order_item_id, roastery_id, product_id, again)
      select i.id, ${shop}, ${id}, false from order_item i join product_variant v on v.id = i.product_variant_id
      where v.product_id = ${id}`.execute(stage.world.db);
    expect((await first(browser)).runsOut).toBeNull();
  });

  it("does not count a bag that went wrong", async () => {
    const { email, browser } = await stage.customer();
    await say(browser, { ...FRUITY, bagLastsDays: 7 });
    const number = await has(email, GUJI);
    await stage.given.clock({ to: "2027-04-25T15:00:00Z" });
    expect((await first(browser)).runsOut).not.toBeNull();
    await sql`insert into problem_report (order_id, order_item_id, reason, wants, bags, amount_cents, status, decided_by, decided_at,
                                        cost_on)
      select o.id, i.id, 'wrong_coffee', 'refund', 1, 0, 'approved', 'rule', now(), 'roastery'
      from orders o join order_item i on i.order_id = o.id where o.number = ${number}`.execute(
      stage.world.db,
    );
    expect((await first(browser)).runsOut).toBeNull();
    expect((await browser.call(getTaste, {})).bags).toBe(0);
  });

  it("is in the copy of their data", async () => {
    const { email, browser } = await stage.customer();
    await say(browser, FRUITY);
    await stage.given.points({ email, points: 150 });
    await browser.call(askForCopy, {});
    const mail = (await stage.given.mails({ to: email })).find((m) => m.template === "copy_of_data");
    const token = decodeURIComponent(/account\/copy\/([^\s"<)]+)/.exec(mail?.text ?? "")?.[1] ?? "");
    const copy = await browser.call(openCopy, { params: { token } });
    const table = (file: string) => copy.tables.find((t) => t.file === file)?.rows ?? [];
    expect(table("account")).toContainEqual(["You like", "fruity and bright"]);
    expect(table("points").map((r) => r[1])).toEqual([150]);
  });
});
