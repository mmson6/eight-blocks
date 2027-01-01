import {
  addDaysOff,
  addShopDevice,
  answerItsMe,
  askForShop,
  askItsMe,
  backForRoast,
  cancelRoast,
  changeBatch,
  chooseAfterStop,
  deleteDaysOff,
  didTheyLetMeIn,
  endFriendLink,
  endItsMe,
  getBatch,
  getCoffee,
  getGreen,
  getGreenHere,
  getOrder,
  getPlace,
  getPulse,
  getRoast,
  getRoastLog,
  getShopCode,
  getShopCoffee,
  getShopOrder,
  greenIsHere,
  greenOrdered,
  handOver,
  keepTeamPhone,
  listShopNotes,
  makeFriendLink,
  makeWebLink,
  notePrinted,
  savePlace,
  sendTaps,
  sendToMe,
  setExtra,
  setShopDevice,
  signOutDevice,
  soldOutOnce,
  sortRoast,
  takeOffShelf,
  tickPacked,
  tickStopStep,
  type WaitingTap,
  weighBatch,
  whoAmI,
  whoIsOnShift,
} from "@eightblocks/contracts";
import { sql } from "kysely";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { adminUrl, type Browser, type StageForTest, startStage } from "./harness";

// Lists that several people of a shop share, and what a device sends when its signal is back (roasters 4.1 to 4.23, 5.4, 6.12, 10.5), over HTTP
// and on a real database. Blue Door roasts on Tuesday, April 20, 2027, and its bags are ready on Wednesday from 10:00 am.

const GUJI = "blue-door/ethiopia-guji-hambela";
const RWANDA = "blue-door/rwanda-nyamasheke";
const shop = "blue-door";
const params = { shop };
type NewTap = WaitingTap extends infer T ? (T extends WaitingTap ? Omit<T, "id" | "ago"> : never) : never;

describe.skipIf(!adminUrl)("several hands in one shop", () => {
  let stage: StageForTest;
  beforeEach(async () => {
    stage = await startStage();
  });
  afterEach(async () => {
    expect(stage.problems).toEqual([]);
    await stage.close();
  });

  const roast = (b: Browser, on = "2027-04-20") => b.call(getRoast, { params: { ...params, on } });
  const idOf = async (b: Browser, name: RegExp, on?: string) => {
    const c = (await roast(b, on)).coffees.find((x) => name.test(x.name));
    if (!c) throw new Error(`${name} is not in the roast`);
    return c.id;
  };
  let n = 0;
  const tap = (t: NewTap, ago = 0): WaitingTap =>
    ({ ...t, ago, id: `0c9f7f0e-3f2a-4c56-9d0c-${String(++n).padStart(12, "0")}` }) as WaitingTap;
  const send = async (b: Browser, ...taps: WaitingTap[]) =>
    (await b.call(sendTaps, { params, body: { taps } })).taps.map((t) => [t.state, t.code]);

  /** Two orders for Tuesday, so that there is something to roast. */
  const orders = async () => {
    const who = [
      ["dana@example.com", "Dana Kim", GUJI],
      ["omar@example.com", "Omar Diaz", RWANDA],
    ] as const;
    const made: { readonly email: string; readonly number: string }[] = [];
    for (const [email, name, coffee] of who)
      made.push({ email, number: (await stage.given.order({ email, name, lines: [{ coffee }] })).number });
    return made;
  };

  /** An iPad that Ana has let in. */
  const tablet = async (): Promise<Browser & { readonly deviceId: string }> => {
    const ipad = stage.browser();
    const secret = `a-long-word-that-this-ipad-has-made-up-${Math.random()}`;
    const { id, code } = await ipad.call(askForShop, {
      body: { kind: "tablet", platform: "ios", model: "iPad", secret },
    });
    const ana = await stage.team("ana");
    await ana.call(addShopDevice, { params, body: { code } });
    expect(await ipad.call(didTheyLetMeIn, { params: { id }, body: { secret } })).toEqual({ state: "added" });
    const answer = await ipad.raw({ method: "POST", url: "/v1/auth/sign-in/device", body: { id, secret } });
    expect(answer.statusCode).toBe(200);
    return Object.assign(ipad, { deviceId: id });
  };

  it("shows the same ticks to everybody at the packing table", async () => {
    const jamie = await stage.team("jamie");
    const ipad = await tablet();
    const ana = await stage.team("ana");
    await ana.call(setShopDevice, { params: { ...params, id: ipad.deviceId }, body: { place: "roaster" } });
    const { number } = await stage.given.order({
      email: "dana@example.com",
      name: "Dana Kim",
      lines: [{ coffee: GUJI, quantity: 2 }],
    });
    const mine = async (b: Browser) => (await roast(b)).bagsToPack.filter((x) => x.number === number);
    const bags = await mine(jamie);
    expect(bags.map((x) => [x.called, x.bag, x.n, x.of, x.packed])).toEqual([
      ["Dana Kim", 1, 1, 2, null],
      ["Dana Kim", 2, 2, 2, null],
    ]);
    const item = bags[0]?.item ?? "";
    await ipad.call(tickPacked, { params, body: { bags: [{ item, bag: 2 }], packed: true } });
    expect((await mine(jamie)).map((x) => x.packed?.by ?? null)).toEqual([null, "Roaster"]);
    await jamie.call(tickPacked, { params, body: { bags: [{ item, bag: 1 }], packed: true } });
    // The second time says nothing new, and does not change who it was.
    await ipad.call(tickPacked, { params, body: { bags: [{ item, bag: 1 }], packed: true } });
    expect((await mine(ipad)).map((x) => x.packed?.by ?? null)).toEqual(["Jamie", "Roaster"]);
    await jamie.call(tickPacked, { params, body: { bags: [{ item, bag: 2 }], packed: false } });
    expect((await mine(ipad)).map((x) => x.packed?.by ?? null)).toEqual(["Jamie", null]);
  });

  it("knows what is weighed and in the roaster, also on the other device", async () => {
    await orders();
    const [ana, jamie] = [await stage.team("ana"), await stage.team("jamie")];
    const { id } = await roast(ana);
    const product = await idOf(ana, /Guji/);
    const done = async (b: Browser) =>
      (await roast(b)).coffees.find((x) => x.id === product)?.done.map((x) => [x.number, x.state, x.by]) ??
      [];
    await send(jamie, tap({ what: "batch_in", roast: id, product, number: 1, greenLb: 4.7 }));
    await send(ana, tap({ what: "batch_in", roast: id, product, number: 2, greenLb: null }));
    expect(await done(ana)).toEqual([
      [1, "in_work", "Jamie"],
      [2, "checked", "Ana"],
    ]);
    await send(ana, tap({ what: "batch_out", roast: id, product, number: 2 }));
    const batch = { coffeeId: product, roastId: id, number: 1, greenLb: 4.7, roastedLb: 3.5, note: null };
    const weighed = await jamie.call(weighBatch, { params, body: batch });
    expect(await done(ana)).toEqual([[1, "weighed", "Jamie"]]);

    // Why it lost so much, and a second look at the scale.
    const log = { params: { ...params, id: weighed.id } };
    await jamie.call(changeBatch, { ...log, body: { because: "scale", roastedLb: 4 } });
    expect(await jamie.call(getBatch, log)).toMatchObject({
      number: 1,
      by: "Jamie",
      because: "scale",
      roastedLb: 4,
      was: { greenLb: 4.7, roastedLb: 3.5 },
      mayWeighAgain: true,
    });
    const row = (await ana.call(getRoastLog, { params, query: {} })).batches.find((x) => x.id === weighed.id);
    expect(row).toMatchObject({ because: "scale", isCorrected: true, number: 1 });
    // The day after, only whoever leads the shop weighs it again.
    await stage.given.clock({ to: "2027-04-22T10:00:00-05:00" });
    expect((await jamie.ask(changeBatch, { ...log, body: { roastedLb: 3.9 } })).code).toBe("too_late");
    expect((await jamie.call(getBatch, log)).mayWeighAgain).toBe(false);
    expect((await ana.ask(changeBatch, { ...log, body: { roastedLb: 3.9 } })).status).toBe(200);
  });

  it("divides only what is missing when the amounts change in the middle of a roast", async () => {
    await orders();
    const [ana, jamie] = [await stage.team("ana"), await stage.team("jamie")];
    const plan = await roast(ana);
    const product = await idOf(ana, /Guji/);
    const POUND = 453.59237;
    const shelf = (pounds: number) =>
      ana.call(setExtra, {
        params: { ...params, id: plan.id },
        body: { product, website: 0, shelf: Math.round(pounds * POUND) },
      });
    const now = async () => {
      const c = (await roast(jamie)).coffees.find((x) => x.id === product);
      const lb = (grams = 0) => Math.round((grams / POUND) * 10) / 10;
      return { count: c?.batches?.count, each: lb(c?.batches?.eachGrams), green: lb(c?.greenGrams) };
    };
    // Their drum takes 24 lb.
    await shelf(36);
    const before = await now();
    expect(before).toMatchObject({ count: 2 });
    const put = (number: number, greenLb: number) =>
      send(jamie, tap({ what: "batch_in", roast: plan.id, product, number, greenLb }));
    await put(1, before.each);
    // A scale that says a little less is no reason for another plan.
    await put(1, before.each - 0.3);
    expect(await now()).toEqual(before);
    await shelf(50);
    const after = await now();
    expect(after.count).toBe(3);
    expect(after.each).toBeCloseTo((after.green - before.each + 0.3) / 2, 0);
    await put(2, after.each);
    expect((await now()).each).toBeCloseTo(after.each, 0);
    // It is less after all, and everything that they need is in the roaster.
    await shelf(20);
    expect((await now()).count).toBe(2);
    expect((await roast(ana)).batches).toBe(3);
  });

  it("roasts in the order of the shop, and keeps it for the next roast", async () => {
    await orders();
    const jamie = await stage.team("jamie");
    const before = (await roast(jamie)).coffees.map((x) => x.id);
    expect(before.length).toBeGreaterThan(1);
    const wanted = [...before].reverse();
    await jamie.call(sortRoast, { params, body: { products: wanted } });
    expect((await roast(jamie)).coffees.map((x) => x.id)).toEqual(wanted);
    expect((await roast(jamie)).bagsToPack.map((x) => x.product)).toEqual(
      [...(await roast(jamie)).bagsToPack]
        .sort((a, b) => wanted.indexOf(a.product) - wanted.indexOf(b.product))
        .map((x) => x.product),
    );
    await jamie.call(notePrinted, { params, body: { what: "stickers" } });
  });

  it("leaves a coffee out of one roast, and it is there again for the next one", async () => {
    await orders();
    const jamie = await stage.team("jamie");
    const page = async () =>
      stage.browser().call(getCoffee, { params: { shop, coffee: "ethiopia-guji-hambela" }, query: {} });
    const product = await idOf(jamie, /Guji/);
    expect((await page()).roast).toMatchObject({ on: "2027-04-20", insteadOf: null });
    const at = { params: { ...params, id: product } };
    const { without, backFor } = await jamie.call(soldOutOnce, at);
    expect(without).toBe("2027-04-20");
    expect((await page()).roast).toMatchObject({ on: backFor, insteadOf: null });
    expect((await roast(jamie)).coffees.find((x) => x.id === product)?.without ?? true).toBe(true);
    await jamie.call(backForRoast, at);
    expect((await page()).roast).toMatchObject({ on: "2027-04-20", insteadOf: null });
  });

  it("asks only the people of one coffee, and roasts the others as planned", async () => {
    const made = await orders();
    const ana = await stage.team("ana");
    const { id } = await roast(ana);
    const [guji, rwanda] = [await idOf(ana, /Guji/), await idOf(ana, /Rwanda/)];
    const body = { reason: "green_late" as const, products: [rwanda] };
    expect(await ana.call(cancelRoast, { params: { ...params, id }, body })).toEqual({ orders: 1 });
    const choices = await Promise.all(
      made.map(async ({ email, number }) => {
        const mine = await stage.browser().signIn((await stage.given.signedIn({ email })).person);
        return (await mine.call(getOrder, { params: { number } })).choice;
      }),
    );
    expect(choices).toEqual([null, expect.objectContaining({ kind: "cannot_make" })]);
    // The roast goes on, and Dana's bag with it.
    const after = await roast(ana);
    expect(after.status).not.toBe("cancelled");
    expect(after.coffees.find((c) => c.id === guji)).toMatchObject({ bags: 1 });
  });

  it("takes green coffee in without a price, and asks whoever leads the shop for it", async () => {
    await stage.given.business();
    const [ana, jamie] = [await stage.team("ana"), await stage.team("jamie")];
    await ana.call(keepTeamPhone, {
      body: { platform: "ios", token: "phone-of-ana", timeZone: "America/Chicago" },
    });
    const { lots } = await ana.call(getGreen, { params });
    const guji = lots.find((l) => l.word === "Guji");
    if (!guji) throw new Error("no Guji on the shelf");
    await ana.call(greenOrdered, {
      params,
      body: { lines: [{ lotId: guji.id, bags: 2 }], arrives: "2027-05-03" },
    });
    const here = await jamie.call(getGreenHere, { params });
    expect(JSON.stringify(here)).not.toMatch(/cents/i);
    const waits = here.waits.find((w) => w.lot === guji.id);
    expect(waits).toMatchObject({ name: guji.name, pounds: 2 * guji.bagLb });
    const body = { purchase: waits?.id ?? null, lot: null, name: null, pounds: 130 };
    await jamie.call(greenIsHere, { params, body });
    expect((await jamie.ask(greenIsHere, { params, body })).code).toBe("changed_meanwhile");
    expect((await jamie.call(getGreenHere, { params })).arrivedToday).toEqual([
      { lot: guji.id, name: guji.name, pounds: 130, by: "Jamie" },
    ]);
    expect((await ana.call(getGreen, { params })).withoutPrice).toMatchObject([
      { word: "Guji", pounds: 130, by: "Jamie" },
    ]);
    // Something that nobody has ordered here.
    await jamie.call(greenIsHere, {
      params,
      body: { purchase: null, lot: null, name: "Kenya Nyeri", pounds: 66 },
    });
    expect((await ana.call(getGreen, { params })).withoutPrice).toHaveLength(2);
    await stage.settle();
    const { notes } = await ana.call(listShopNotes, { params });
    const arrived = notes.map((x) => x.title).filter((title) => title.includes("has arrived"));
    expect(arrived.sort()).toEqual([
      "Jamie says that Guji Hambela has arrived",
      "Jamie says that Kenya Nyeri has arrived",
    ]);
  });

  it("counts taps that have waited, each of them once", async () => {
    const [ana, jamie] = [await stage.team("ana"), await stage.team("jamie")];
    const dana = await stage.given.order({
      email: "dana@example.com",
      name: "Dana Kim",
      lines: [{ coffee: GUJI }],
    });
    const omar = await stage.given.order({
      email: "omar@example.com",
      name: "Omar Diaz",
      lines: [{ coffee: RWANDA }],
    });
    await stage.given.until({ number: dana.number, status: "ready" });
    await stage.given.clock({ to: "2027-04-21T10:12:00-05:00" });
    const give = tap(
      { what: "hand_over", numbers: [dana.number], proof: "code", code: "0000", idSeen: false },
      600,
    );
    expect(await send(jamie, give)).toEqual([["done", null]]);
    // The answer was lost, and it comes once more.
    expect(await send(jamie, { ...give, ago: 700 } as WaitingTap)).toEqual([["known", null]]);
    expect(await ana.call(getShopOrder, { params: { ...params, number: dana.number } })).toMatchObject({
      status: "fulfilled",
    });
    // It said "0000" without a signal, and that was the code of nobody. The bag is gone, and the shop hears it.
    const notes = async () => (await ana.call(listShopNotes, { params })).notes.map((x) => x.title);
    await stage.settle();
    expect(await notes()).toContain("The code for Dana’s bag was wrong");
    // The bag was torn, and that was five minutes ago, too.
    const torn = { what: "another_bag", number: dana.number, item: null, because: "torn" } as const;
    expect(await send(jamie, tap({ ...torn, fromReady: false }, 300))).toEqual([["done", null]]);
    const { history } = await ana.call(getShopOrder, { params: { ...params, number: dana.number } });
    expect(history.at(-1)).toMatchObject({ at: "2027-04-21T15:07:00.000Z" });
    // Two of them handed over the same bag. That is what both wanted.
    await jamie.call(handOver, { params: { ...params, number: omar.number }, body: { proof: "name" } });
    const same = (ago: number) =>
      tap({ what: "hand_over", numbers: [omar.number], proof: "name", code: null, idSeen: false }, ago);
    expect(await send(ana, same(30))).toEqual([["done", null]]);
    // One of them had no signal. It counts once, and the page asks whether it was the same bag.
    expect(await send(ana, same(600))).toEqual([["done", "twice"]]);
    // Nothing that promises something to a customer goes along, and nothing that is three days old.
    const old = tap({ what: "ready", numbers: [omar.number] }, 3 * 86_400 + 60);
    expect(await send(ana, old)).toEqual([["late", "too_late"]]);
    // A "no" stays a "no" when it is asked once more, or the page would say that it counts.
    expect(await send(ana, old)).toEqual([["late", "too_late"]]);
  });

  it("“All of them are here”, and one was cancelled in the meantime: the others stand on the shelf", async () => {
    const jamie = await stage.team("jamie");
    const numbers: string[] = [];
    for (const name of ["Dana Kim", "Omar Diaz", "Lee Park"]) {
      const email = `${name.split(" ")[0]?.toLowerCase()}@example.com`;
      numbers.push((await stage.given.order({ email, name, lines: [{ coffee: GUJI }] })).number);
    }
    const [dana = "", omar = "", lee = ""] = numbers;
    for (const number of numbers) await stage.given.until({ number, status: "roasted" });
    await stage.rows(sql`update orders set status = 'refunded' where number = ${omar}`);
    expect(await send(jamie, tap({ what: "ready", numbers }, 5))).toEqual([["done", null]]);
    const statusOf = async (number: string) =>
      (await jamie.call(getShopOrder, { params: { ...params, number } })).status;
    expect([await statusOf(dana), await statusOf(omar), await statusOf(lee)]).toEqual([
      "ready",
      "refunded",
      "ready",
    ]);
    // Nothing of it counts: then it is a "no", and the page says so.
    expect(await send(jamie, tap({ what: "ready", numbers: [omar] }, 5))).toEqual([["no", "too_late"]]);
  });

  it("a phone in a pocket sends by itself what waited, and the hour of the tap counts", async () => {
    const jamie = await stage.team("jamie");
    const { number } = await stage.given.order({
      email: "dana@example.com",
      name: "Dana Kim",
      lines: [{ coffee: GUJI }],
    });
    await stage.given.until({ number, status: "ready" });
    await stage.given.clock({ to: "2027-04-21T12:12:00-05:00" });
    // It was written down at ten past ten, when the phone knew no better than "a second ago".
    const give = {
      ...tap({ what: "hand_over", numbers: [number], proof: "name", code: null, idSeen: false }, 1),
      at: "2027-04-21T15:10:00.000Z",
    } as WaitingTap;
    expect(await send(jamie, give)).toEqual([["done", null]]);
    const order = await jamie.call(getShopOrder, { params: { ...params, number } });
    expect(JSON.stringify(order)).toContain("2027-04-21T15:10:00.000Z");
    // Later the app itself is awake again, and asks how it went.
    const { at: _, ...asks } = give;
    expect(await send(jamie, { ...asks, ago: 9_000 } as WaitingTap)).toEqual([["known", null]]);
  });

  it("takes every kind of tap, in the order in which they were made", async () => {
    await stage.given.business();
    await orders();
    const [ana, jamie] = [await stage.team("ana"), await stage.team("jamie")];
    const plan = await roast(ana);
    const product = await idOf(ana, /Guji/);
    const item = plan.bagsToPack.find((x) => x.product === product)?.item ?? "";
    const { lots } = await ana.call(getGreenHere, { params });
    const lot = lots[0]?.id ?? "";
    const size = (await ana.call(getShopCoffee, { params: { ...params, id: product } })).sizes[0]?.id ?? "";
    await stage.given.clock({ to: "2027-04-20T17:00:00-05:00" });
    const next = (await ana.call(getShopCoffee, { params: { ...params, id: product } })).next?.on ?? "";
    const said = await send(
      jamie,
      tap(
        {
          what: "weigh",
          roast: plan.id,
          product,
          number: 1,
          greenLb: 4.7,
          roastedLb: 4,
          because: "scale",
          note: null,
        },
        3_000,
      ),
      tap({ what: "batch_in", roast: plan.id, product, number: 1, greenLb: 4.7 }, 3_900),
      tap({ what: "batch_in", roast: plan.id, product, number: 2, greenLb: null }, 2_900),
      tap({ what: "batch_out", roast: plan.id, product, number: 2 }, 2_800),
      tap({ what: "roasted", roast: plan.id, products: [product], on: "2027-04-20" }, 2_000),
      tap({ what: "pack", bags: [{ item, bag: 1 }], packed: true }, 1_800),
      tap({ what: "ready_bags", size, saw: 0, bags: 6, roastedOn: "2027-04-20" }, 1_500),
      tap({ what: "count_green", counts: [{ lot, pounds: 50 }] }, 1_200),
      tap({ what: "green_here", purchase: null, lot: null, name: "Kenya Nyeri", pounds: 66 }, 900),
      tap({ what: "sold_out", coffee: product, on: next }, 600),
      tap({ what: "shelf_right" }, 300),
    );
    expect(said.map(([state, code]) => (state === "done" ? "done" : `${state} ${code}`))).toEqual(
      said.map(() => "done"),
    );
    const now = await roast(ana);
    expect(now.coffees.find((x) => x.id === product)).toMatchObject({
      roasted: true,
      done: [{ number: 1, state: "weighed", greenGrams: 2132, because: "scale", by: "Jamie" }],
    });
    expect(now.bagsToPack.find((x) => x.item === item)?.packed?.by).toBe("Jamie");
    expect(Date.parse(now.roastedAt ?? "") || null).not.toBe(0);
    expect((await ana.call(getShopCoffee, { params: { ...params, id: product } })).without).toBe(next);
    // It was about the roast that the page had named, and by now that is another one.
    expect(
      await send(jamie, tap({ what: "sold_out", coffee: await idOf(ana, /Rwanda/), on: "2027-04-20" }, 1)),
    ).toEqual([["no", "changed_meanwhile"]]);
  });

  it("the wrong bag on the shelf and back, both without a signal: nobody hears that it is ready", async () => {
    const jamie = await stage.team("jamie");
    const { number } = await stage.given.order({
      email: "dana@example.com",
      name: "Dana Kim",
      lines: [{ coffee: GUJI }],
    });
    await stage.given.until({ number, status: "roasted" });
    await stage.given.clock({ to: "2027-04-21T14:00:00-05:00" });
    for (const waited of [600, 2 * 3600]) {
      expect(
        await send(
          jamie,
          tap({ what: "ready", numbers: [number] }, waited),
          tap({ what: "undo_ready", numbers: [number] }, waited - 40),
        ),
      ).toEqual([
        ["done", null],
        ["done", null],
      ]);
      await stage.given.clock({ minutes: 5 });
      expect(await stage.mailsTo("dana@example.com")).not.toContain("ready");
      expect(await jamie.call(getShopOrder, { params: { ...params, number } })).toMatchObject({
        status: "roasted",
      });
    }
    // And without the undo she does.
    await send(jamie, tap({ what: "ready", numbers: [number] }, 600));
    await stage.given.clock({ minutes: 1 });
    expect(await stage.mailsTo("dana@example.com")).toContain("ready");
  });

  it("another device sees at once what is weighed, also when nothing was ever corrected", async () => {
    await orders();
    const [ana, jamie] = [await stage.team("ana"), await stage.team("jamie")];
    const plan = await roast(ana);
    const product = await idOf(ana, /Guji/);
    const stamp = async () => (await ana.call(getPulse, { params, body: {} })).stamp;
    const before = await stamp();
    const weighed = { what: "weigh", roast: null, product, number: 1, because: null, note: null } as const;
    await send(jamie, tap({ ...weighed, greenLb: 4.7, roastedLb: 4 }, 1));
    const after = await stamp();
    expect(after).not.toBe(before);
    expect(plan.status).toBe("open");
    // Two scales, two weights: the later one counts, and the list names both.
    await send(jamie, tap({ ...weighed, roast: plan.id, greenLb: 4.7, roastedLb: 4 }, 20));
    await send(ana, tap({ ...weighed, roast: plan.id, greenLb: 4.7, roastedLb: 3.9 }, 10));
    await stage.settle();
    const { notes } = await ana.call(listShopNotes, { params });
    expect(notes.map((n) => [n.title, n.body])).toContainEqual([
      "Ana corrected a weight",
      "Guji Hambela, batch 1: 3.9 lb out. Before that it said 4 lb out.",
    ]);
    expect(await stamp()).not.toBe(after);
  });

  it("another device renews its lists for a stopped roast, new hours and days off, before any notice is written", async () => {
    for (const { number } of await orders()) await stage.given.until({ number, status: "ready" });
    const ana = await stage.team("ana");
    let last = (await ana.call(getPulse, { params, body: {} })).stamp;
    const isNew = async () => {
      const { stamp } = await ana.call(getPulse, { params, body: {} });
      const other = stamp !== last;
      last = stamp;
      return other;
    };
    expect(await isNew()).toBe(false);
    await stage.given.stopBatch({
      shop,
      coffee: "ethiopia-guji-hambela",
      roastedOn: "2027-04-20",
      kind: "safety",
      message: "There may be metal in it.",
    });
    expect(await isNew()).toBe(true);
    const { hours } = await ana.call(getPlace, { params });
    await ana.call(savePlace, {
      params,
      body: { hours: hours.map((h) => ({ ...h, closes: h.closes - 30 })) },
    });
    expect(await isNew()).toBe(true);
    const { id } = await ana.call(addDaysOff, { params, body: { from: "2027-05-01", until: "2027-05-01" } });
    expect(await isNew()).toBe(true);
    await ana.call(deleteDaysOff, { params: { ...params, id } });
    expect(await isNew()).toBe(true);
    expect(await isNew()).toBe(false);
  });

  it("another device renews its lists for new amounts, a friend who comes, a stop that is done, and a bag that is off the shelf", async () => {
    const dana = await stage.customer();
    const { number } = await stage.given.order({
      email: dana.email,
      name: "Dana Kim",
      lines: [{ coffee: GUJI }],
    });
    const ana = await stage.team("ana");
    let last = "";
    const isNew = async () => {
      const { stamp } = await ana.call(getPulse, { params, body: {} });
      const other = stamp !== last;
      last = stamp;
      return other;
    };
    await isNew();
    expect(await isNew()).toBe(false);
    // The owner adds some from home, and somebody weighs green coffee for the first batch.
    const plan = await roast(ana);
    const product = await idOf(ana, /Guji/);
    await ana.call(setExtra, { params: { ...params, id: plan.id }, body: { product, website: 1360 } });
    expect(await isNew()).toBe(true);
    await dana.browser.call(makeFriendLink, { params: { number }, body: {} });
    expect(await isNew()).toBe(true);
    await dana.browser.call(endFriendLink, { params: { number } });
    expect(await isNew()).toBe(true);

    await stage.given.until({ number, status: "ready" });
    const { stopId } = await stage.given.stopBatch({
      shop,
      coffee: "ethiopia-guji-hambela",
      roastedOn: "2027-04-20",
      kind: "quality",
      message: "It tastes of smoke.",
    });
    await stage.settle();
    await isNew();
    await ana.call(tickStopStep, { params: { ...params, id: stopId, step: "shelf" }, body: { done: true } });
    expect(await isNew()).toBe(true);
    await dana.browser.call(chooseAfterStop, { params: { number, id: stopId }, body: { option: "refund" } });
    await stage.settle();
    expect(await isNew()).toBe(true);
    await ana.call(takeOffShelf, { params: { ...params, number }, body: { sellAgain: false } });
    expect(await isNew()).toBe(true);
    expect(await isNew()).toBe(false);
  });

  it("forgets nothing that a tablet has tapped before it was signed out, and takes nothing after that", async () => {
    await orders();
    const [ana, ipad] = [await stage.team("ana"), await tablet()];
    const plan = await roast(ana);
    const [bag] = plan.bagsToPack;
    const bags = [{ item: bag?.item ?? "", bag: 1 }];
    await stage.given.clock({ minutes: 60 });
    await ana.call(signOutDevice, { params: { ...params, id: ipad.deviceId } });
    await stage.given.clock({ minutes: 30 });
    // It is a stranger from now on, and only its old taps still find their way.
    expect((await ipad.ask(tickPacked, { params, body: { bags, packed: true } })).status).toBe(404);
    expect(await send(ipad, tap({ what: "pack", bags, packed: true }, 45 * 60))).toEqual([["done", null]]);
    expect(await send(ipad, tap({ what: "pack", bags, packed: false }, 5 * 60))).toEqual([
      ["no", "signed_out"],
    ]);
    expect((await roast(ana)).bagsToPack[0]?.packed?.by).toMatch(/iPad|Tablet/);
  });

  it("shows the code of the shop to everybody, and counts for whoever leads it", async () => {
    const [ana, jamie] = [await stage.team("ana"), await stage.team("jamie")];
    const code = await jamie.call(getShopCode, { params });
    expect(code).toEqual({ url: expect.stringMatching(/\/[a-z]+\?qr$/), scans: null });
    expect((await ana.call(getShopCode, { params })).scans).toEqual(expect.any(Number));
  });

  it("opens a page of the website once, and ends with “It is me”", async () => {
    const ana = await stage.team("ana");
    const made = await ana.call(makeWebLink, { params, body: { to: "/payouts" } });
    const url = new URL(made.url);
    const page = stage.browser();
    const first = await page.raw({ method: "GET", url: url.pathname });
    expect([first.statusCode, first.headers.location]).toEqual([302, "/roaster/blue-door/payouts"]);
    expect((await page.call(whoAmI, {})).me?.email).toBe("ana@bluedoorroasters.example");
    const again = await stage.browser().raw({ method: "GET", url: url.pathname });
    expect(again.headers.location).toBe("/signin?error=CODE_ENDED");
    await stage.settle();
    expect(await stage.mailsTo("ana@bluedoorroasters.example")).not.toContain("new_device");

    // Their own account opens in the same way, and nothing else does.
    const own = await ana.call(makeWebLink, { params, body: { to: "/account/devices", ours: true } });
    const account = await stage.browser().raw({ method: "GET", url: new URL(own.url).pathname });
    expect(account.headers.location).toBe("/account/devices");
    for (const to of ["/admin", "/accounting", "//elsewhere.example"])
      expect((await ana.ask(makeWebLink, { params, body: { to, ours: true } })).status).toBeGreaterThan(399);

    // On a tablet the page ends as soon as somebody says that they are done.
    const ipad = await tablet();
    expect((await ipad.ask(makeWebLink, { params, body: { to: "/account", ours: true } })).status).toBe(404);
    const ana2 = await stage.team("ana");
    await ana2.call(keepTeamPhone, {
      body: { platform: "ios", token: "phone-of-ana", timeZone: "America/Chicago" },
    });
    const person = (await ipad.call(whoIsOnShift, { params }))[0]?.id ?? "";
    const { id } = await ipad.call(askItsMe, { params, body: { person } });
    await ana2.call(answerItsMe, { params: { id }, body: { isMe: true } });
    const link = await ipad.call(makeWebLink, { params, body: { to: "/payouts" } });
    const shown = stage.browser();
    await shown.raw({ method: "GET", url: new URL(link.url).pathname });
    expect((await shown.call(whoAmI, {})).me).not.toBeNull();

    // The bank wants a sign-in of its own. That would stay on the tablet for the next person, so the page goes to Ana.
    for (const what of ["page", "file"] as const)
      await ipad.call(sendToMe, {
        params,
        body: { to: what === "page" ? "/open/bank" : "/tax/year/folder?year=2026", what },
      });
    await ipad.call(sendToMe, { params, body: { to: "/open/bank", what: "page" } });
    await stage.settle();
    const mine = (await stage.given.mails({ to: "ana@bluedoorroasters.example" })).filter(
      (m) => m.template === "go_on_here",
    );
    expect(mine).toHaveLength(2);
    expect(mine.map((m) => m.text).join()).toContain("/roaster/blue-door/open/bank");
    expect(mine.map((m) => m.text).join()).toContain("/roaster/blue-door/tax/year/folder?year=2026");
    expect(stage.outside.notices.on("phone-of-ana").filter((n) => n.title === "Go on here")).toHaveLength(1);
    expect((await ana.ask(sendToMe, { params, body: { to: "/payouts", what: "page" } })).status).toBe(404);

    await ipad.call(endItsMe, { params });
    expect((await shown.call(whoAmI, {})).me).toBeNull();
    expect((await ipad.ask(sendToMe, { params, body: { to: "/payouts", what: "page" } })).status).toBe(403);
  });
});
