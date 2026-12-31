import { readFileSync } from "node:fs";
import path from "node:path";
import {
  addCoffee,
  answerStoreChange,
  changeCoffee,
  changeMany,
  deleteCoffee,
  deleteGood,
  deleteRecipe,
  deleteSize,
  finishImport,
  getCoffee,
  getImport,
  getRoast,
  getRoaster,
  getShopCoffee,
  getShopOrder,
  getStickers,
  getStore,
  importFromStore,
  listGoods,
  listShopCoffees,
  lookAtBag,
  lookAtSet,
  markRoasted,
  pauseShop,
  saveGood,
  saveRecipe,
  saveSet,
  saveSize,
  setCoffeePhotos,
  setCoffeeState,
  setImportColumns,
  setReadyBags,
  setStore,
  sortCoffees,
  stopBatch,
  whatItKeeps,
  wouldLike,
} from "@eightblocks/contracts";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { adminUrl, type Browser, type StageForTest, startStage } from "./harness";

// The shelf of a shop, as its owner changes it (Web 8.1 to 8.5, 8.11 to 8.17, 8.20 to 8.24), over HTTP and on a real
// database. Today is Thursday, April 15, 2027.

const GUJI = "blue-door/ethiopia-guji-hambela";
const RWANDA = "blue-door/rwanda-nyamasheke";
const shop = "blue-door";
const params = { shop };
const picture = (name: string) =>
  readFileSync(path.resolve(import.meta.dirname, `../../../assets/demo/${name}.jpg`));

describe.skipIf(!adminUrl)("the shelf of a shop", () => {
  let stage: StageForTest;
  beforeEach(async () => {
    stage = await startStage();
  });
  afterEach(async () => {
    expect(stage.problems).toEqual([]);
    await stage.close();
  });
  const team = async (who: "ana" | "mia" | "jamie" | "theo"): Promise<Browser> => {
    const email = who === "theo" ? "theo@cedarandsons.example" : `${who}@bluedoorroasters.example`;
    const { person } = await stage.given.signedIn({ email });
    return stage.browser().signIn(person);
  };
  const idOf = async (b: Browser, name: string): Promise<string> => {
    const { coffees } = await b.call(listShopCoffees, { params });
    const found = coffees.find((c) => c.name.includes(name));
    if (!found) throw new Error(`No coffee "${name}"`);
    return found.id;
  };
  const page = (coffee: string) => stage.browser().ask(getCoffee, { params: { shop, coffee }, query: {} });
  const send = async (b: Browser, name: string, what = "coffee"): Promise<{ id: string; url: string }> => {
    const answer = await b.send(`/v1/roaster/${shop}/pictures/${what}`, picture(name), "image/jpeg");
    expect(answer.statusCode).toBe(200);
    return answer.json();
  };

  it("shows every coffee, and what a bag leaves only to whoever may see the numbers", async () => {
    await stage.given.order({
      email: "dana@example.com",
      name: "Dana Kim",
      lines: [{ coffee: GUJI, quantity: 2 }],
    });
    const [ana, jamie, theo] = [await team("ana"), await team("jamie"), await team("theo")];
    const bare = await ana.call(listShopCoffees, { params });
    expect(bare.coffees.map((c) => c.name)).toEqual([
      "Ethiopia Guji Hambela",
      "Rwanda Nyamasheke",
      "House Espresso",
      "Brazil Cerrado",
      "Honduras Marcala",
      "Decaf Peru Cajamarca",
    ]);
    // Without the price of the green nobody guesses.
    expect(bare).toMatchObject({ seesNumbers: false, storeChanges: 0 });
    expect(bare.coffees[0]).toMatchObject({
      status: "published",
      days: [2],
      ordered: 2,
      missing: [],
      sizes: [
        { label: "12 oz", cents: 2200, keeps: null },
        { label: "2 lb", cents: 5200 },
      ],
    });

    await stage.given.costs();
    const seen = await ana.call(listShopCoffees, { params });
    expect(seen.seesNumbers).toBe(true);
    // 22.00 − 6.38 beans − 0.68 bag − 0.69 card = 14.25 at the counter. The 15 cents of a card are for a whole payment,
    // and that is 1.3 bags until their own orders say it.
    expect(seen.coffees[0]?.sizes[0]?.keeps).toEqual({ counter: 1425, again: 1187, first: 967 });
    const id = await idOf(ana, "Guji");
    const sheet = await ana.call(getShopCoffee, { params: { shop, id } });
    expect(sheet).toMatchObject({
      lossBps: 1300,
      madeOf: [{ name: "Ethiopia Guji Hambela", centsPerLb: 740, lbInShop: 92, shareBps: 10_000 }],
      sold: { bags: 2, people: 1 },
      recipes: [{ method: "v60", waterF: 203, steps: [{ at: 0, toGrams: 45 }, {}, {}, { at: 165 }] }],
    });
    expect(await ana.call(whatItKeeps, { params: { shop, id }, query: { grams: 340, cents: 2300 } })).toEqual(
      { keeps: { counter: 1522, again: 1274, first: 1044 } },
    );

    const staff = await jamie.call(listShopCoffees, { params });
    expect(staff.seesNumbers).toBe(false);
    expect(staff.coffees.flatMap((c) => c.sizes.map((s) => s.keeps))).toEqual(
      Array.from({ length: 8 }, () => null),
    );
    expect(await jamie.call(getShopCoffee, { params: { shop, id } })).toMatchObject({
      madeOf: null,
      lossBps: null,
    });
    expect(
      (await jamie.ask(whatItKeeps, { params: { shop, id }, query: { grams: 340, cents: 1 } })).code,
    ).toBe("not_yours");
    expect((await theo.ask(getShopCoffee, { params: { shop, id } })).status).toBe(404);
    // Theo's own shop does not know this coffee, whatever he writes into the address.
    expect((await theo.ask(getShopCoffee, { params: { shop: "cedar-and-sons", id } })).status).toBe(404);
  });

  it("a coffee goes on sale with four things, and is a draft again when it loses one", async () => {
    const [ana, jamie] = [await team("ana"), await team("jamie")];
    const { days } = await ana.call(listShopCoffees, { params });
    const tuesday = days.find((d) => d.weekday === 2)?.id ?? "";
    const name = "Peru La Coipa";

    const half = await ana.call(addCoffee, { params, body: { name, cents: 2100, publish: true } });
    expect(half).toMatchObject({ status: "draft", missing: ["taste", "roast_day"], warnings: ["no_photo"] });
    expect((await page("peru-la-coipa")).status).toBe(404);

    const { id } = half;
    const change = (body: object) => ana.call(changeCoffee, { params: { shop, id }, body });
    expect(
      await change({ taste: "chocolate_nutty", notes: ["red apple", "caramel", "cocoa"], days: [tuesday] }),
    ).toMatchObject({ status: "draft", missing: [] });
    expect(
      await ana.call(setCoffeeState, { params: { shop, id }, body: { state: "on_sale" } }),
    ).toMatchObject({
      status: "published",
    });
    expect((await page("peru-la-coipa")).body).toMatchObject({
      name,
      notes: ["red apple", "caramel", "cocoa"],
    });

    // The law wants the list, and "organic" needs a paper.
    expect(await change({ flavored: true })).toMatchObject({ status: "draft", missing: ["ingredients"] });
    expect(await change({ flavored: false, organic: true })).toMatchObject({
      missing: ["organic_certificate"],
    });
    expect(await change({ organic: false })).toMatchObject({ status: "draft", missing: [] });
    expect(
      (await ana.ask(changeCoffee, { params: { shop, id }, body: { bestFrom: 28, bestUntil: 7 } })).code,
    ).toBe("invalid_request");
    // An address of their own store in the text is only pointed out.
    expect(await change({ description: "More at www.bluedoor.example" })).toMatchObject({
      warnings: ["no_photo", "leads_elsewhere"],
    });

    // The web address stays, because people have it.
    await ana.call(setCoffeeState, { params: { shop, id }, body: { state: "on_sale" } });
    await change({ name: "Peru La Coipa, Grade 1" });
    expect((await page("peru-la-coipa")).body).toMatchObject({ name: "Peru La Coipa, Grade 1" });

    // Staff says "sold out" and nothing else.
    await jamie.call(setCoffeeState, { params: { shop, id }, body: { state: "sold_out" } });
    expect((await page("peru-la-coipa")).body).toMatchObject({ problem: "sold_out" });
    await jamie.call(setCoffeeState, { params: { shop, id }, body: { state: "on_sale" } });
    for (const state of ["archived", "draft", "season_over"] as const) {
      const no = await jamie.ask(setCoffeeState, { params: { shop, id }, body: { state } });
      expect(no.code).toBe("not_yours");
    }
    expect((await jamie.ask(changeCoffee, { params: { shop, id }, body: { name: "Mine" } })).code).toBe(
      "not_yours",
    );

    // A copy has everything but the photos, under a name of its own.
    const copy = await ana.call(addCoffee, { params, body: { name: "", copyOf: id } });
    expect(await ana.call(getShopCoffee, { params: { shop, id: copy.id } })).toMatchObject({
      name: "Peru La Coipa, Grade 1, copy",
      status: "draft",
      sizes: [{ cents: 2100 }],
      days: [tuesday],
    });
    await ana.call(deleteCoffee, { params: { shop, id: copy.id } });
    expect((await ana.ask(getShopCoffee, { params: { shop, id: copy.id } })).status).toBe(404);
  });

  it("a coffee somebody bought is archived and never deleted, and its bags stay in the roast", async () => {
    const { number } = await stage.given.order({
      email: "dana@example.com",
      name: "Dana Kim",
      lines: [{ coffee: RWANDA }],
    });
    const ana = await team("ana");
    const id = await idOf(ana, "Rwanda");
    expect((await ana.ask(deleteCoffee, { params: { shop, id } })).details).toEqual({ why: "history" });
    await ana.call(setCoffeeState, { params: { shop, id }, body: { state: "archived" } });
    expect((await page("rwanda-nyamasheke")).body).toMatchObject({ problem: "gone" });
    expect(await ana.call(getShopOrder, { params: { shop, number } })).toMatchObject({
      status: "placed",
      items: [{ name: "Rwanda Nyamasheke" }],
    });
  });

  it("a new price counts for new orders, and a size that was sold is only switched off", async () => {
    const { number } = await stage.given.order({
      email: "dana@example.com",
      name: "Dana Kim",
      lines: [{ coffee: GUJI, size: "2 lb" }],
    });
    const ana = await team("ana");
    const id = await idOf(ana, "Guji");
    const size = async (label: string) =>
      (await ana.call(getShopCoffee, { params: { shop, id } })).sizes.find((s) => s.label === label);
    const save = (body: object) =>
      ana.ask(saveSize, { params: { shop, id }, body: { grinds: ["whole_bean"], ...body } as never });

    await save({ grams: 2268, cents: 9200 });
    expect(await size("5 lb")).toMatchObject({ cents: 9200, grinds: ["whole_bean"] });
    // The same size twice is a slip.
    expect((await save({ grams: 2268, cents: 9000 })).details).toMatchObject({ why: "there_already" });
    const two = await size("2 lb");
    await save({ size: two?.id, grams: 907, cents: 5400 });
    expect((await ana.call(getShopOrder, { params: { shop, number } })).items[0]?.cents).toBe(5200);

    await ana.call(deleteSize, { params: { shop, id, size: two?.id ?? "" } });
    expect(await size("2 lb")).toMatchObject({ available: false, cents: 5400 });
    await ana.call(deleteSize, { params: { shop, id, size: (await size("5 lb"))?.id ?? "" } });
    expect(await size("5 lb")).toBeUndefined();
    // Without a size that can be bought it is no offer anymore.
    const last = await ana.call(deleteSize, { params: { shop, id, size: (await size("12 oz"))?.id ?? "" } });
    expect(last).toMatchObject({ status: "draft", missing: ["price"] });
  });

  it("a bag that waited names a way on for whatever cannot be bought anymore", async () => {
    await stage.given.order({
      email: "dana@example.com",
      name: "Dana Kim",
      lines: [{ coffee: GUJI, size: "2 lb" }],
    });
    const ana = await team("ana");
    const id = await idOf(ana, "Guji");
    const { sizes } = await ana.call(getShopCoffee, { params: { shop, id } });
    const idWith = (label: string) => sizes.find((s) => s.label === label)?.id ?? "";
    const line = async (label: string) => {
      const wish = { grind: "whole_bean" as const, quantity: 1, from: "roast" as const, saw: null };
      const body = { lines: [{ variantId: idWith(label), ...wish }], shops: [] };
      return (await stage.browser().call(lookAtBag, { body })).lines[0];
    };
    expect(await line("2 lb")).toMatchObject({ problem: null, otherSize: null });
    await ana.call(deleteSize, { params: { shop, id, size: idWith("2 lb") } });
    expect(await line("2 lb")).toMatchObject({
      problem: "size_gone",
      size: "2 lb",
      otherSize: { variantId: idWith("12 oz"), size: "12 oz", priceCents: 2200 },
    });
    await ana.call(pauseShop, { params: { shop }, body: { until: "2027-06-03" } });
    expect(await line("12 oz")).toMatchObject({ problem: "shop_paused", seller: { backOn: "2027-06-03" } });
    // Nothing of it can be bought during the break, so no other size either.
    expect(await line("2 lb")).toMatchObject({ problem: "size_gone", otherSize: null });
    await ana.call(setCoffeeState, { params: { shop, id }, body: { state: "archived" } });
    // Its own page says what comes closest.
    expect(await line("12 oz")).toMatchObject({
      problem: "gone",
      coffeeSlug: "ethiopia-guji-hambela",
      seller: { name: "Blue Door Roasters", slug: shop },
    });
  });

  it("bags that are ready stand there for seven days after the roast", async () => {
    const [ana, jamie] = [await team("ana"), await team("jamie")];
    const id = await idOf(ana, "Rwanda");
    const size = (await ana.call(getShopCoffee, { params: { shop, id } })).sizes[0]?.id ?? "";
    const put = (bags: number, roastedOn: string) =>
      jamie.ask(setReadyBags, { params, body: { size, bags, roastedOn } });
    expect((await put(6, "2027-04-13")).body).toEqual({ until: "2027-04-20", bags: 6 });
    expect((await page("rwanda-nyamasheke")).body).toMatchObject({ sizes: [{ ready: "2027-04-13" }] });
    expect((await put(6, "2027-04-16")).details).toMatchObject({ why: "not_yet" });
    expect((await put(6, "2027-04-07")).details).toMatchObject({ why: "too_old" });
    await stage.given.clock({ days: 6 });
    expect((await page("rwanda-nyamasheke")).body).toMatchObject({ sizes: [{ ready: null }] });
    expect((await jamie.call(getShopCoffee, { params: { shop, id } })).sizes[0]?.ready).toBeNull();
  });

  it("a recipe with a clock, for one coffee or for all with the same roast", async () => {
    const ana = await team("ana");
    const id = await idOf(ana, "Guji");
    const body = {
      coffeeGrams: 30,
      waterGrams: 500,
      waterF: 200,
      grind: "coarse" as const,
      steps: [
        { at: 240, toGrams: null, text: "Press slowly" },
        { at: 0, toGrams: 500, text: "Pour all of it" },
      ],
      sameRoastToo: true,
    };
    expect(await ana.call(saveRecipe, { params: { shop, id, method: "french_press" }, body })).toEqual({
      coffees: 2,
    });
    const other = await ana.call(getShopCoffee, { params: { shop, id: await idOf(ana, "Rwanda") } });
    expect(other.recipes).toMatchObject([
      { method: "french_press", waterF: 200, steps: [{ text: "Pour all of it" }, { at: 240 }] },
    ]);
    expect((await page("rwanda-nyamasheke")).body).toMatchObject({
      brews: [{ method: "french_press", steps: [{ at: 0, text: "Pour all of it" }, { at: 240 }] }],
    });
    await ana.call(deleteRecipe, { params: { shop, id: other.id, method: "french_press" } });
    expect((await page("rwanda-nyamasheke")).body).toMatchObject({ brews: [] });
  });

  it("photos stand in the order they were put in, and one that goes takes its file with it", async () => {
    const ana = await team("ana");
    const id = await idOf(ana, "Guji");
    const first = await send(ana, "shelf");
    const second = await send(ana, "tray");
    const [demo] = (await ana.call(getShopCoffee, { params: { shop, id } })).photos;
    const set = (photos: { id?: string; upload?: string }[]) =>
      ana.call(setCoffeePhotos, { params: { shop, id }, body: { photos } });
    await set([{ upload: first.id }, { id: demo?.id ?? "" }, { upload: second.id }]);
    const now = (await ana.call(getShopCoffee, { params: { shop, id } })).photos;
    expect(now.map((p) => p.url)).toEqual([first.url, demo?.url, second.url]);
    // A picture belongs to whoever sent it, and is used once.
    const theo = await team("theo");
    expect((await theo.ask(setCoffeePhotos, { params: { shop, id }, body: { photos: [] } })).status).toBe(
      404,
    );

    await set([{ id: now[2]?.id ?? "" }]);
    await stage.settle();
    expect((await ana.call(getShopCoffee, { params: { shop, id } })).photos.map((p) => p.url)).toEqual([
      second.url,
    ]);
    const files = [...stage.outside.files.all.keys()].filter((k) => k.startsWith("coffees/"));
    expect(files).toHaveLength(1);
    const text = await ana.send(
      `/v1/roaster/${shop}/pictures/coffee`,
      Buffer.from("no picture"),
      "image/jpeg",
    );
    expect(text.json()).toMatchObject({ error: { code: "invalid_request" } });
  });

  it("changes several at once, and says before what it will do", async () => {
    await stage.given.costs();
    await stage.given.order({ email: "dana@example.com", name: "Dana Kim", lines: [{ coffee: GUJI }] });
    const ana = await team("ana");
    const ids = [await idOf(ana, "Guji"), await idOf(ana, "Brazil")];
    const change = { what: "price" as const, how: "add" as const, cents: 100, grams: 340 };
    const look = await ana.call(changeMany, { params, body: { ids, change, look: true } });
    expect(look).toMatchObject({
      ordered: 1,
      lines: [
        {
          name: "Ethiopia Guji Hambela",
          now: "$22.00",
          after: "$23.00",
          keepsNow: 1425,
          keepsThen: 1522,
          canLose: 6,
        },
        { name: "Brazil Cerrado", now: "$17.00", after: "$18.00" },
      ],
    });
    expect((await page("ethiopia-guji-hambela")).body).toMatchObject({ sizes: [{ priceCents: 2200 }, {}] });
    await ana.call(changeMany, { params, body: { ids, change, look: false } });
    expect((await page("ethiopia-guji-hambela")).body).toMatchObject({ sizes: [{ priceCents: 2300 }, {}] });

    const days = (await ana.call(listShopCoffees, { params })).days.map((d) => d.id);
    const both = await ana.call(changeMany, {
      params,
      body: { ids, change: { what: "days", days }, look: false },
    });
    expect(both.lines[1]).toMatchObject({ now: "Thursday", after: "Tuesday and Thursday" });
    // Without any day they leave the page.
    const none = await ana.call(changeMany, {
      params,
      body: { ids, change: { what: "days", days: [] }, look: false },
    });
    expect(none.lines[0]?.missing).toEqual(["roast_day"]);
    expect(
      (await ana.call(listShopCoffees, { params })).coffees.filter((c) => c.status === "draft"),
    ).toHaveLength(2);
  });

  it("a set has one price and one date", async () => {
    await stage.given.costs();
    const ana = await team("ana");
    const [guji, rwanda, house] = [
      await idOf(ana, "Guji"),
      await idOf(ana, "Rwanda"),
      await idOf(ana, "House"),
    ];
    const items = [guji, rwanda].map((coffee) => ({ coffee, grams: 170 }));
    const look = await ana.call(lookAtSet, { params, body: { items, cents: 2100 } });
    expect(look).toMatchObject({ oneByOneCents: 2250, days: [2] });
    expect(look.leavesCents).toBeGreaterThan(900);
    // Tuesday and Thursday never meet.
    const apart = await ana.call(lookAtSet, {
      params,
      body: { items: [...items, { coffee: house, grams: 170 }] },
    });
    expect(apart).toMatchObject({ days: [], leavesCents: null });

    const body = { name: "The Tuesday Two", items, cents: 2100, maxPerRoast: 10, publish: true };
    const saved = await ana.call(saveSet, { params, body });
    expect(saved).toMatchObject({ status: "published", missing: [] });
    expect((await page("the-tuesday-two")).body).toMatchObject({
      name: "The Tuesday Two",
      sizes: [{ label: "2 × 6 oz", priceCents: 2100 }],
    });
    expect((await ana.ask(deleteCoffee, { params: { shop, id: guji } })).details).toEqual({ why: "a_set" });
    expect(
      await ana.call(saveSet, {
        params,
        body: { ...body, items: [...items, { coffee: house, grams: 170 }] },
      }),
    ).toMatchObject({ status: "draft", missing: ["roast_day"] });
  });

  it("roasts a set coffee by coffee, and tells whoever has one of them in it", async () => {
    const [ana, jamie] = [await team("ana"), await team("jamie")];
    const ids = [await idOf(ana, "Guji"), await idOf(ana, "Rwanda")];
    await ana.call(saveSet, {
      params,
      body: {
        name: "The Tuesday Two",
        items: ids.map((coffee) => ({ coffee, grams: 170 })),
        cents: 2100,
        publish: true,
      },
    });
    expect((await page("the-tuesday-two")).body).toMatchObject({
      set: [{ name: "Ethiopia Guji Hambela", grams: 170 }, { name: "Rwanda Nyamasheke" }],
      // The bags in it, until the set has a picture of its own.
      photos: [{ alt: "Bag of Ethiopia Guji Hambela" }, { alt: "Bag of Rwanda Nyamasheke" }],
    });
    const { number } = await stage.given.order({
      email: "dana@example.com",
      name: "Dana Kim",
      lines: [{ coffee: "blue-door/the-tuesday-two", size: "2 × 6 oz", quantity: 2 }],
    });
    // The owner changes the set. Dana still gets what she bought.
    const setId = await idOf(ana, "Tuesday Two");
    const { sizes } = await ana.call(getShopCoffee, { params: { shop, id: setId } });
    const packed = async () =>
      (await ana.call(getShopCoffee, { params: { shop, id: setId } })).sizes[0]?.ready?.bags ?? 0;
    await jamie.call(setReadyBags, {
      params,
      body: { size: sizes[0]?.id ?? "", bags: 3, roastedOn: "2027-04-13" },
    });
    expect(await packed()).toBe(3);
    await ana.call(saveSet, {
      params,
      body: {
        id: setId,
        name: "The Tuesday Two",
        items: [ids[0] ?? "", await idOf(ana, "Marcala")].map((coffee) => ({ coffee, grams: 170 })),
        cents: 2100,
        publish: true,
      },
    });
    // Three are packed with the old coffees, so nobody can buy them as the new ones.
    expect(await packed()).toBe(0);
    const on = "2027-04-20";
    const plan = await jamie.call(getRoast, { params: { shop, on } });
    expect(plan.coffees.map((c) => [c.name, c.bags, c.hereGrams])).toEqual([
      ["Ethiopia Guji Hambela", 2, 340],
      ["Rwanda Nyamasheke", 2, 340],
    ]);
    // The letter before the roast says it, too. Nobody can roast a set.
    await stage.given.clock({ to: "2027-04-19T23:05:00Z" });
    const letter = (await stage.given.mails({ to: "ana@bluedoorroasters.example" })).find(
      (m) => m.template === "before_roast",
    );
    expect(letter?.text).toContain("Rwanda Nyamasheke: 0.75 lb");
    expect(letter?.text).not.toContain("Tuesday Two");
    const { stickers } = await jamie.call(getStickers, { params, query: { roast: on } });
    // They come out of the printer in the order in which the bags are filled: coffee by coffee.
    expect(stickers.map((s) => [s.coffee, s.size])).toEqual([
      ["Ethiopia Guji Hambela", "6 oz"],
      ["Ethiopia Guji Hambela", "6 oz"],
      ["Rwanda Nyamasheke", "6 oz"],
      ["Rwanda Nyamasheke", "6 oz"],
    ]);

    await stage.given.clock({ to: "2027-04-20T15:00:00Z" });
    const roast = (products: string[]) =>
      jamie.call(markRoasted, { params: { shop, id: plan.id }, body: { products } });
    expect(await roast([ids[0] ?? ""])).toEqual({ orders: 0 });
    expect(await roast(ids)).toEqual({ orders: 1 });
    // The Rwanda was not right. Dana has it in her set.
    const body = {
      product: ids[1] ?? "",
      roastedOn: on,
      kind: "quality" as const,
      message: "It tastes of smoke.",
    };
    expect(await ana.call(stopBatch, { params, body })).toMatchObject({ people: 1 });
    expect((await ana.call(getShopOrder, { params: { shop, number } })).items[0]?.stopped).toBe(true);
    // And a coffee that is gone takes its sets with it.
    await ana.call(setCoffeeState, { params: { shop, id: ids[0] ?? "" }, body: { state: "sold_out" } });
    expect((await page("the-tuesday-two")).body).toMatchObject({ problem: "sold_out" });
  });

  it("shows other things and sells none of them", async () => {
    const ana = await team("ana");
    const mug = await send(ana, "counter", "shop");
    const { id } = await ana.call(saveGood, {
      params,
      body: { name: "Blue Door mug", cents: 1600, upload: mug.id },
    });
    await ana.call(saveGood, { params, body: { name: "Gift card", cents: 1000, from: true, shown: false } });
    expect(await ana.call(listGoods, { params })).toMatchObject({
      goods: [
        { name: "Blue Door mug", cents: 1600, photo: mug.url },
        { name: "Gift card", from: true, shown: false },
      ],
      wouldSell: false,
    });
    const page_ = await stage.browser().call(getRoaster, { params: { shop }, query: {} });
    expect(page_.counterItems).toMatchObject([{ name: "Blue Door mug", priceCents: 1600 }]);
    await ana.call(saveGood, { params, body: { id, name: "Blue Door mug", cents: 1800 } });
    expect((await ana.call(listGoods, { params })).goods[0]).toMatchObject({ cents: 1800, photo: mug.url });
    await ana.call(deleteGood, { params: { shop, id } });
    await ana.call(wouldLike, { params, body: { feature: "sell_goods" } });
    await ana.call(wouldLike, { params, body: { feature: "sell_goods", note: "Mugs and filters" } });
    expect(await ana.call(listGoods, { params })).toMatchObject({
      goods: [{ name: "Gift card" }],
      wouldSell: true,
    });
  });

  it("stands in the order the owner chose", async () => {
    const ana = await team("ana");
    const { coffees } = await ana.call(listShopCoffees, { params });
    const ids = coffees.map((c) => c.id).reverse();
    await ana.call(sortCoffees, { params, body: { ids } });
    expect((await ana.call(listShopCoffees, { params })).coffees.map((c) => c.id)).toEqual(ids);
  });

  // ---- Bringing coffees in ------------------------------------------------------------------------------

  const product = (id: number, title: string, price: string, more: object = {}) => ({
    id,
    title,
    product_type: "Coffee",
    body_html: "<p>Notes: jasmine, peach, black tea</p>",
    variants: [{ title: "12 oz", price, available: true }],
    images: [{ src: `https://cdn.example/${id}.jpg` }],
    ...more,
  });

  it("brings coffees in from their own store, as drafts or on sale, and looks there every night", async () => {
    const { theirStore } = stage.outside;
    const list = [
      product(1, "Kenya Nyeri", "24.00"),
      product(2, "Winter Blend", "19.00", { body_html: "<p>For cold mornings.</p>" }),
      {
        id: 3,
        title: "Blue Door Mug",
        product_type: "Merch",
        variants: [{ title: "Default Title", price: "16.00" }],
      },
      product(4, "Rwanda Nyamasheke", "23.00"),
    ];
    theirStore.stores.set("bluedoorroasters.example", list);
    theirStore.pictures.set("https://cdn.example/1.jpg", new Uint8Array(picture("nyeri")));
    const ana = await team("ana");

    const from = (url: string) => ana.ask(importFromStore, { params, body: { url } });
    expect((await from("nobody.example")).details).toMatchObject({ why: "no_store" });
    expect((await from("http://127.0.0.1/admin")).details).toMatchObject({ why: "no_address" });
    const { id } = (await from("https://www.bluedoorroasters.example/collections/all")).body;
    expect(id).toBeUndefined();
    const { id: job } = (await from("bluedoorroasters.example")).body;

    const found = await ana.call(getImport, { params: { shop, id: job } });
    expect(found).toMatchObject({
      source: "shopify_feed",
      from: "bluedoorroasters.example",
      columns: null,
      skipped: ["Blue Door Mug"],
      coffees: [
        { name: "Kenya Nyeri", taste: "fruity_bright", missing: [], known: false },
        { name: "Winter Blend", taste: null, missing: ["taste"] },
        // It stands on their page here already.
        { name: "Rwanda Nyamasheke", known: true },
      ],
    });
    const coffees = found.coffees.map((c) => ({ ref: c.ref, publish: true }));
    expect(await ana.call(finishImport, { params: { shop, id: job }, body: { coffees } })).toEqual({
      published: 1,
      drafts: 1,
    });
    expect((await ana.ask(finishImport, { params: { shop, id: job }, body: { coffees } })).code).toBe(
      "changed_meanwhile",
    );
    await stage.settle();
    expect((await page("kenya-nyeri")).body).toMatchObject({
      name: "Kenya Nyeri",
      sizes: [{ priceCents: 2400 }],
    });
    const nyeri = await ana.call(getShopCoffee, { params: { shop, id: await idOf(ana, "Kenya Nyeri") } });
    expect(nyeri.photos).toHaveLength(1);

    // The next night two prices are others, one coffee is new, and one is gone.
    await ana.call(setStore, { params, body: { takePriceUpToCents: 100 } });
    theirStore.stores.set("bluedoorroasters.example", [
      product(1, "Kenya Nyeri", "25.00"),
      product(4, "Rwanda Nyamasheke", "23.00"),
      product(5, "Peru La Coipa", "21.00"),
    ]);
    await stage.given.clock({ days: 1 });
    const store = await ana.call(getStore, { params });
    // A dollar was allowed. The rest waits for a yes.
    expect((await page("kenya-nyeri")).body).toMatchObject({ sizes: [{ priceCents: 2500 }] });
    expect(store.link).toMatchObject({
      url: "bluedoorroasters.example",
      looksEveryNight: true,
      silent: false,
    });
    expect(store.changes).toMatchObject([
      { kind: "gone", name: "Winter Blend", here: "Here", there: "Not there" },
      { kind: "new_coffee", name: "Peru La Coipa", here: "Not here", there: "$21.00" },
      { kind: "new_coffee", name: "Rwanda Nyamasheke", there: "$23.00" },
    ]);
    expect(await stage.mailsTo("ana@bluedoorroasters.example")).toContain("store_changed");

    const [gone, fresh, twin] = store.changes.map((c) => c.id);
    await ana.call(answerStoreChange, { params, body: { ids: [gone ?? "", fresh ?? ""], take: true } });
    await ana.call(answerStoreChange, { params, body: { ids: [twin ?? ""], take: false } });
    const after = await ana.call(listShopCoffees, { params });
    expect(after.coffees.find((c) => c.name === "Winter Blend")?.status).toBe("archived");
    expect(after.coffees.find((c) => c.name === "Peru La Coipa")?.status).toBe("draft");
    expect(after.storeChanges).toBe(0);
    // Not now means: not again tomorrow either.
    await stage.given.clock({ days: 1 });
    expect((await ana.call(getStore, { params })).changes).toEqual([]);

    // Three silent nights, and we stop and say so.
    theirStore.silent = true;
    for (let night = 0; night < 3; night++) await stage.given.clock({ days: 1 });
    expect((await ana.call(getStore, { params })).link).toMatchObject({
      looksEveryNight: false,
      silent: true,
    });
  });

  it("brings coffees in from a file and remembers what the owner said about it", async () => {
    const ana = await team("ana");
    const csv = [
      "Token,Item Name,Variation Name,Price,Description,Categories",
      'A1,Kenya Nyeri,12oz,24.00,"Notes: blackcurrant, grapefruit, tomato",Coffee',
      "A1,Kenya Nyeri,lg,54.00,,Coffee",
      "B2,Paper filters,100,9.00,,Gear",
      "C3,Peru La Coipa,12oz,,Caramel and cocoa,Coffee",
    ].join("\r\n");
    const url = `/v1/roaster/${shop}/imports/file/square?name=square_catalog.csv`;
    const pdf = await ana.send(url, Buffer.from("%PDF-1.7 nothing"), "application/x-sheet");
    expect(pdf.json()).toMatchObject({ error: { details: { why: "a_pdf" } } });
    const { id } = (await ana.send(url, Buffer.from(csv), "application/x-sheet")).json() as { id: string };

    const look = () => ana.call(getImport, { params: { shop, id } });
    expect(await look()).toMatchObject({
      source: "square",
      from: "square_catalog.csv",
      lines: 4,
      coffeeLines: 2,
      unclear: ["lg"],
      skipped: ["Paper filters", "Peru La Coipa"],
      columns: [
        { name: "Token", means: "leave_out", first: "A1" },
        { name: "Item Name", means: "name", first: "Kenya Nyeri" },
        { name: "Variation Name", means: "size" },
        { name: "Price", means: "price", first: "24.00" },
        { name: "Description", means: "description" },
        { name: "Categories", means: "leave_out" },
      ],
    });
    await ana.call(setImportColumns, {
      params: { shop, id },
      body: { sizes: { lg: 907 }, columns: { Categories: "taste" } },
    });
    const again = await look();
    expect(again).toMatchObject({
      unclear: [],
      coffees: [{ sizes: [{ grams: 340 }, { grams: 907, cents: 5400 }] }],
    });
    expect(again.columns?.find((c) => c.name === "Categories")?.means).toBe("taste");

    const ref = again.coffees[0]?.ref ?? "";
    expect(
      await ana.call(finishImport, { params: { shop, id }, body: { coffees: [{ ref, publish: false }] } }),
    ).toEqual({ published: 0, drafts: 1 });
    // The next file of this system is read right from the start.
    const next = (await ana.send(url, Buffer.from(csv), "application/x-sheet")).json() as { id: string };
    expect(await ana.call(getImport, { params: { shop, id: next.id } })).toMatchObject({
      unclear: [],
      coffees: [{ known: true }],
    });
  });

  it("reads the label of a bag", async () => {
    const ana = await team("ana");
    stage.outside.labelReader.label = {
      name: "Peru La Coipa",
      origin: "Cajamarca, Peru",
      producer: null,
      variety: "Caturra",
      process: "Washed",
      roastLevel: "medium",
      notes: ["red apple", "caramel", "cocoa"],
      grams: 340,
    };
    const answer = await ana.send(`/v1/roaster/${shop}/label`, picture("perug"), "image/jpeg");
    expect(answer.json()).toMatchObject({ label: { name: "Peru La Coipa", variety: "Caturra", grams: 340 } });
    const jamie = await team("jamie");
    expect((await jamie.send(`/v1/roaster/${shop}/label`, picture("perug"), "image/jpeg")).statusCode).toBe(
      403,
    );
  });
});
