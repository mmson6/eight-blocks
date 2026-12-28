import {
  addToShelf,
  askForCopy,
  buyItAgain,
  changeOnShelf,
  deleteAccount,
  getShelf,
  listNotes,
  openCopy,
  saveBrew,
  saveTaste,
} from "@eightblocks/contracts";
import { sql } from "kysely";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { adminUrl, type Browser, type StageForTest, startStage } from "./harness";

// The coffee at home (App 6.1 to 6.15), over HTTP and on a real database. Today is Thursday, April 15, 2027. Blue Door roasts on
// Tuesdays, and Cedar & Sons on Fridays.

const GUJI = "blue-door/ethiopia-guji-hambela";
const PINK = "cedar-and-sons/colombia-pink-bourbon";
type Shelf = Awaited<ReturnType<typeof look>>;
const look = (b: Browser) => b.call(getShelf, {});
const bagOf = (s: Shelf, name: string) => {
  const bag = s.bags.find((b) => b.name.includes(name));
  if (!bag) throw new Error(`No ${name} on the shelf`);
  return bag;
};

describe.skipIf(!adminUrl)("the shelf at home", () => {
  let stage: StageForTest;
  let dana: { email: string; browser: Browser };
  beforeEach(async () => {
    stage = await startStage();
    dana = await stage.customer();
    // One bag a week: 18 cups in seven days.
    await dana.browser.call(saveTaste, { body: { brew: "pour_over", family: null, bagLastsDays: 7 } });
  });
  afterEach(async () => {
    expect(stage.problems).toEqual([]);
    await stage.close();
  });
  /** Bought, roasted, and in her hands. */
  const has = async (coffee: string, quantity = 1, o: { ship?: string[]; grind?: string } = {}) => {
    const { number } = await stage.given.order({
      email: dana.email,
      lines: [{ coffee, quantity, ...(o.grind ? { grind: o.grind } : {}) }],
      ...(o.ship ? { ship: o.ship } : {}),
    });
    await stage.given.until({ number, status: o.ship ? "delivered" : "handed_over" });
    return number;
  };
  const at = (to: string) => stage.given.clock({ to });
  const change = (id: string, body: object) =>
    dana.browser.call(changeOnShelf, { params: { id }, body: body as never });

  it("has everything they bought by itself, with its age and what is left", async () => {
    expect(await look(dana.browser)).toMatchObject({
      bags: [],
      tried: 0,
      next: null,
      usualBrew: "pour_over",
    });
    // Paid, and not at home yet.
    const { number } = await stage.given.order({ email: dana.email, lines: [{ coffee: GUJI }] });
    expect((await look(dana.browser)).bags).toEqual([]);
    // Roasted on Tuesday, picked up on Wednesday, April 21.
    await stage.given.until({ number, status: "handed_over" });
    const [guji, ...others] = (await look(dana.browser)).bags;
    expect(others).toEqual([]);
    expect(guji).toMatchObject({
      name: "Ethiopia Guji Hambela",
      roaster: "Blue Door Roasters",
      page: { market: "chicago", shop: "blue-door", coffee: "ethiopia-guji-hambela" },
      coffee: { slug: "ethiopia-guji-hambela", priceCents: 2200 },
      order: { number, item: expect.any(String) },
      last: { size: "12 oz", grind: "whole_bean", quantity: 1, get: "pickup", cents: 2200 },
      state: "open",
      roastedOn: "2027-04-20",
      daysOld: 1,
      cups: 18,
      full: 18,
      runsOutOn: "2027-04-28",
      again: null,
      note: null,
      brew: null,
    });
    expect(guji?.best.from.localeCompare("2027-04-20")).toBe(1);
    // The recipe of the roaster comes along, with what the scale shows.
    expect(guji?.recipes[0]).toMatchObject({
      method: "v60",
      coffeeGrams: 15,
      steps: expect.arrayContaining([expect.objectContaining({ toGrams: expect.any(Number) })]),
    });
    await at("2027-04-25T15:00:00Z");
    expect(bagOf(await look(dana.browser), "Guji")).toMatchObject({ daysOld: 5, cups: 8 });
    // Nothing was written for it.
    expect((await sql`select 1 from shelf_bag`.execute(stage.world.db)).rows).toEqual([]);
  });

  it("believes whoever counts, and leaves the other bags as they were", async () => {
    await has(PINK);
    await has(GUJI);
    // The Pink Bourbon was roasted on the 16th, so it goes first.
    await at("2027-04-24T15:00:00Z");
    const before = await look(dana.browser);
    expect(before.bags.map((b) => b.name)).toEqual(["Ethiopia Guji Hambela", "Colombia Pink Bourbon"]);
    const pink = bagOf(before, "Pink");
    expect(pink.cups).toBeLessThan(18);
    expect(bagOf(before, "Guji").cups).toBe(18);
    await change(pink.id, { cups: 16 });
    const after = await look(dana.browser);
    expect(bagOf(after, "Pink").cups).toBe(16);
    expect(bagOf(after, "Guji").cups).toBe(18);
    await at("2027-04-25T15:00:00Z");
    const next = await look(dana.browser);
    expect(bagOf(next, "Pink").cups).toBe(13);
    expect(bagOf(next, "Guji").cups).toBe(18);
    // More than a bag holds cannot be in it.
    await change(pink.id, { cups: 300 });
    expect(bagOf(await look(dana.browser), "Pink").cups).toBe(18);
  });

  it("finishes a bag, gives it away, freezes it, takes it off, and takes that back", async () => {
    await has(GUJI);
    const { id } = bagOf(await look(dana.browser), "Guji");
    for (const state of ["finished", "given_away", "taken_off"]) {
      await change(id, { state });
      expect((await look(dana.browser)).bags).toEqual([]);
      await change(id, { state: "open" });
      expect(bagOf(await look(dana.browser), "Guji")).toMatchObject({ cups: 18, state: "open" });
    }
    // Two weeks in the freezer. It comes out as old as it went in, and nobody drank from it.
    await change(id, { state: "frozen" });
    await at("2027-05-05T15:00:00Z");
    expect(bagOf(await look(dana.browser), "Guji")).toMatchObject({
      state: "frozen",
      cups: 18,
      daysOld: 1,
      runsOutOn: null,
    });
    await change(id, { state: "open" });
    expect(bagOf(await look(dana.browser), "Guji")).toMatchObject({ daysOld: 1, runsOutOn: "2027-05-12" });
  });

  it("takes the cups of the timer off their own bag, and remembers how it was", async () => {
    await has(GUJI);
    const { id } = bagOf(await look(dana.browser), "Guji");
    const brew = (verdict?: "sour" | "right" | "bitter") =>
      dana.browser.call(saveBrew, {
        body: { bag: id, method: "v60", coffeeGrams: 30, ...(verdict ? { verdict } : {}) },
      });
    await brew("sour");
    const now = await look(dana.browser);
    expect(bagOf(now, "Guji")).toMatchObject({ cups: 16, brew: { method: "v60", verdict: "sour" } });
    expect(now.usualBrew).toBe("v60");
    // Two of the day's cups were counted already.
    await at("2027-04-22T15:00:00Z");
    expect(bagOf(await look(dana.browser), "Guji").cups).toBe(15);
    await brew("right");
    expect(bagOf(await look(dana.browser), "Guji").brew?.verdict).toBe("right");
    expect((await sql`select 1 from brew_log`.execute(stage.world.db)).rows).toHaveLength(2);
  });

  it("takes a bag from anywhere, also from a roaster that is not here", async () => {
    const { email: _, browser } = dana;
    const add = (body: object) => browser.ask(addToShelf, { body: body as never });
    const kenya = { name: "Kenya Karimikui", roaster: "Halsted Street", roastedOn: "2027-04-12", grams: 340 };
    expect((await add(kenya)).status).toBe(200);
    expect(await look(browser)).toMatchObject({
      tried: 1,
      byHand: [{ name: "Kenya Karimikui", roaster: "Halsted Street", again: null, since: "2027-04-15" }],
      bags: [
        {
          name: "Kenya Karimikui",
          page: null,
          coffee: null,
          order: null,
          last: null,
          daysOld: 3,
          cups: 18,
          // What a roaster did not say: from one week after the roast to four.
          best: { from: "2027-04-19", until: "2027-05-10" },
          recipes: [],
        },
      ],
      // It runs out, and nobody here can roast it.
      next: null,
    });
    // One of ours, half full, bought at the counter. Then our names count.
    const { id: coffeeId } = await stage.world.db
      .selectFrom("product")
      .select("id")
      .where("slug", "=", "colombia-pink-bourbon")
      .executeTakeFirstOrThrow();
    const pink = {
      coffeeId,
      name: "PINK BOURBON 12OZ",
      roaster: "CEDAR",
      roastedOn: "2027-04-09",
      grams: 340,
    };
    await add({ ...pink, cups: 9 });
    const found = bagOf(await look(browser), "Pink");
    expect(found).toMatchObject({
      name: "Colombia Pink Bourbon",
      roaster: "Cedar & Sons Coffee",
      cups: 9,
      coffee: { slug: "colombia-pink-bourbon" },
      order: null,
    });
    // What they think of such a bag stands with it.
    await change(found.id, { again: true, note: "Try it colder." });
    expect(bagOf(await look(browser), "Pink")).toMatchObject({ again: true, note: "Try it colder." });
    await change(found.id, { state: "finished" });
    const over = await look(browser);
    expect(over.bags).toHaveLength(1);
    expect(over.byHand.find((b) => b.name.includes("Pink"))).toMatchObject({
      again: true,
      note: "Try it colder.",
    });
    // Tomorrow's roast, a year that is wrong, and a coffee that nobody has.
    expect((await add({ ...kenya, roastedOn: "2027-04-30" })).code).toBe("invalid_request");
    expect((await add({ ...kenya, roastedOn: "2017-04-12" })).code).toBe("invalid_request");
    expect((await add({ ...pink, coffeeId: "00000000-0000-4000-8000-000000000000" })).code).toBe("not_found");
  });

  it("keeps an opinion with the order, and a note without one on the shelf", async () => {
    const number = await has(GUJI);
    const bag = () => look(dana.browser).then((s) => bagOf(s, "Guji"));
    const { id, order } = await bag();
    const item = order?.item ?? "";
    // "Would you buy it again?" belongs to the order. There the roaster counts it.
    const wrong = await dana.browser.ask(changeOnShelf, { params: { id }, body: { again: true } });
    expect(wrong.code).toBe("invalid_request");
    await change(id, { note: "Peachy as pour-over." });
    const note = async () => (await dana.browser.call(listNotes, {})).coffees[0]?.note;
    expect([(await bag()).note, await note()]).toEqual(["Peachy as pour-over.", "Peachy as pour-over."]);
    await dana.browser.call(buyItAgain, { params: { number }, body: { item, again: true, note: "" } });
    expect(await bag()).toMatchObject({ again: true, note: null });
    expect(await note()).toBeNull();
  });

  it("says when to order next, before it is urgent and when it is", async () => {
    await has(GUJI, 2, { grind: "drip" });
    // Two bags last until May 5. The last roast that comes in time is on Tuesday, May 4.
    await at("2027-04-24T15:00:00Z");
    const early = await look(dana.browser);
    expect(early.next).toMatchObject({
      name: "Ethiopia Guji Hambela",
      on: "2027-05-05",
      hurry: false,
      same: true,
      get: "pickup",
      roast: { on: "2027-05-04" },
      comesOn: "2027-05-05",
      coffee: { slug: "ethiopia-guji-hambela" },
    });
    expect(early.next?.bag).toBe(early.bags[0]?.id);
    expect(early.bags[0]).toMatchObject({ full: 36, last: { grind: "drip", quantity: 2 } });
    await at("2027-05-02T15:00:00Z");
    expect((await look(dana.browser)).next).toMatchObject({ hurry: true, roast: { on: "2027-05-04" } });
    // Something is on its way: nobody has to think of anything.
    await stage.given.order({ email: dana.email, lines: [{ coffee: PINK }] });
    expect((await look(dana.browser)).next).toBeNull();
  });

  it("does not show a roast that nobody should drink", async () => {
    await has(GUJI);
    expect((await look(dana.browser)).bags).toHaveLength(1);
    await stage.given.stopBatch({
      shop: "blue-door",
      coffee: "ethiopia-guji-hambela",
      roastedOn: "2027-04-20",
      kind: "safety",
      message: "A piece of metal was found in one bag.",
    });
    expect((await look(dana.browser)).bags).toEqual([]);
  });

  it("belongs to one person, goes with them, and is in the copy of their data", async () => {
    await has(GUJI);
    const lee = await stage.customer("Lee Park");
    const { id } = bagOf(await look(dana.browser), "Guji");
    await change(id, { note: "Mine alone" });
    expect((await look(lee.browser)).bags).toEqual([]);
    for (const wrong of [id, "nothing", "00000000-0000-4000-8000-000000000000"]) {
      const taken = await lee.browser.ask(changeOnShelf, { params: { id: wrong }, body: { cups: 1 } });
      expect(taken.code).toBe("not_found");
    }
    expect((await stage.browser().ask(getShelf, {})).code).toBe("sign_in");

    await dana.browser.call(askForCopy, {});
    const mail = (await stage.given.mails({ to: dana.email })).find((m) => m.template === "copy_of_data");
    const token = decodeURIComponent(/account\/copy\/([^\s"<)]+)/.exec(mail?.text ?? "")?.[1] ?? "");
    const copy = await dana.browser.call(openCopy, { params: { token } });
    const table = (file: string) => copy.tables.find((t) => t.file === file)?.rows ?? [];
    expect(table("your-shelf")).toEqual([
      expect.arrayContaining(["Ethiopia Guji Hambela", "Blue Door Roasters", "open", "Mine alone"]),
    ]);
    expect(table("what-we-told-you-in-the-app").map((r) => r[1])).toContain("Ready to pick up");

    await dana.browser.call(deleteAccount, { body: { because: null } });
    expect(
      (await sql`select 1 from shelf_bag union all select 1 from notice`.execute(stage.world.db)).rows,
    ).toEqual([]);
  });
});
