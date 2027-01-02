import {
  addOwnProblem,
  agreeWithProblem,
  answerShopQuestion,
  askToCollect,
  boxDamaged,
  cancelLabel,
  cancelOrder,
  cannotMake,
  changePerson,
  disagreeWithProblem,
  fromShelf,
  getOrder,
  getQuality,
  getRoast,
  getShopOrder,
  getShopProblem,
  getShopStop,
  getStickers,
  getTalk,
  getTeam,
  getToday,
  getWork,
  handOver,
  joinWaitlist,
  listBoxes,
  listShopOrders,
  listShopProblems,
  lookAtBatch,
  markReady,
  markRoasted,
  moveRoast,
  myShops,
  pauseShop,
  placeTestOrder,
  printLabels,
  removeTestOrder,
  reopenBatch,
  reportProblem,
  resumeShop,
  roastTestOrder,
  setExtra,
  stopBatch,
  tickStopStep,
  undoHandOver,
  undoRoasted,
  writeAboutOrder,
  writeToCustomer,
} from "@eightblocks/contracts";
import { sql } from "kysely";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { adminUrl, type Browser, type StageForTest, startStage } from "./harness";

// The day of a shop (Web group 7 and 14), over HTTP and on a real database. Today is Thursday, April 15, 2027.

const GUJI = "blue-door/ethiopia-guji-hambela";
const RWANDA = "blue-door/rwanda-nyamasheke";
const PINK = "cedar-and-sons/colombia-pink-bourbon";
const shop = "blue-door";
const params = { shop };

describe.skipIf(!adminUrl)("a day in the shop", () => {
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
  const buy = (email: string, name: string, coffee = GUJI, more: Record<string, unknown> = {}) =>
    stage.given.order({ email, name, lines: [{ coffee }], ...more });

  it("opens only for its team, and staff sees no amount", async () => {
    const { number } = await buy("dana@example.com", "Dana Kim");
    const [ana, jamie, theo] = [await team("ana"), await team("jamie"), await team("theo")];
    expect(await ana.call(myShops, {})).toMatchObject({ shops: [{ slug: shop, role: "owner" }] });
    expect(await jamie.call(getWork, { params })).toMatchObject({
      name: "Blue Door Roasters",
      role: "staff",
      state: { is: "open" },
      today: "2027-04-15",
      others: false,
    });
    expect((await theo.ask(getWork, { params })).status).toBe(404);
    expect((await theo.ask(getShopOrder, { params: { shop, number } })).status).toBe(404);
    expect((await stage.browser().ask(getToday, { params })).code).toBe("sign_in");

    const seen = await ana.call(getShopOrder, { params: { shop, number } });
    expect(seen).toMatchObject({
      name: "Dana Kim",
      customer: { name: "Dana K.", isNew: true, broughtBy: "platform", email: null },
      money: {
        coffeeCents: 2200,
        commissionCents: 440,
        commissionBps: 2000,
        because: "first",
        oursCents: 300,
      },
      can: ["cannot_make"],
      next: { on: "2027-04-27" },
    });
    expect(seen.money?.receiveCents).toBe(2200 - 440 - (seen.money?.cardFeeCents ?? 0));
    expect((await jamie.call(getShopOrder, { params: { shop, number } })).money).toBeNull();
    // Moving a whole roast and a break are for whoever leads the shop.
    expect((await jamie.ask(pauseShop, { params, body: { until: null } })).code).toBe("not_yours");
  });

  it("roast, set aside, hand over, with an undo for each", async () => {
    const dana = await buy("dana@example.com", "Dana Kim");
    const box = await buy("lee@example.com", "Lee Park", RWANDA, { ship: [shop] });
    const jamie = await team("jamie");

    const early = await jamie.call(getToday, { params });
    expect(early).toMatchObject({
      fresh: false,
      roast: null,
      next: { on: "2027-04-20", bags: 2, orders: 2 },
    });
    expect(early.fresher.map((l) => l.name)).toEqual(["Lee P.", "Dana K."]);

    await stage.given.clock({ to: "2027-04-20T15:20:00Z" });
    const today = await jamie.call(getToday, { params });
    expect(today.roast).toMatchObject({ on: "2027-04-20", state: { is: "closed" }, orders: 2, batches: 2 });

    const plan = await jamie.call(getRoast, { params: { shop, on: "2027-04-20" } });
    expect(plan.pack.map((p) => [p.name, p.coffee, p.get])).toEqual([
      ["Dana K.", "Ethiopia Guji Hambela", "pickup"],
      ["Lee P.", "Rwanda Nyamasheke", "shipping"],
    ]);
    const guji = plan.coffees.find((c) => c.name === "Ethiopia Guji Hambela");
    // One bag of 12 oz: the roaster needs at least 5 lb of green, and the rest goes on the shelf.
    expect(guji).toMatchObject({ bags: 1, hereGrams: 340, lossBps: 1200, lossKnown: false });
    expect(guji?.batches).toMatchObject({ count: 1, eachGrams: 2268 });

    await jamie.call(setExtra, {
      params: { shop, id: plan.id },
      body: { product: guji?.id ?? "", website: 3402, wholesale: 9072, shelf: 6804 },
    });
    const more = await jamie.call(getRoast, { params: { shop, on: "2027-04-20" } });
    expect(more.coffees[0]).toMatchObject({
      extra: { website: 3402, wholesale: 9072, shelf: 6804 },
      grams: 340 + 3402 + 9072 + 6804,
      batches: { count: 3 },
    });

    const all = { params: { shop, id: plan.id }, body: { products: null } };
    expect(await jamie.call(markRoasted, all)).toEqual({ orders: 2 });
    await jamie.call(undoRoasted, { params: { shop, id: plan.id } });
    expect((await jamie.call(getShopOrder, { params: { shop, number: dana.number } })).state.is).toBe(
      "in_a_roast",
    );
    await jamie.call(markRoasted, all);
    await stage.given.clock({ minutes: 11 });
    expect(await stage.mailsTo("dana@example.com")).toContain("just_roasted");
    expect((await jamie.ask(undoRoasted, { params: { shop, id: plan.id } })).code).toBe("too_late");

    const after = await jamie.call(getRoast, { params: { shop, on: "2027-04-20" } });
    expect(after).toMatchObject({
      state: { is: "roasted" },
      toSetAside: [dana.number],
      toShip: [box.number],
    });
    expect(await jamie.call(markReady, { params, body: { numbers: [dana.number, box.number] } })).toEqual({
      ready: [dana.number],
      not: [box.number],
    });
    const waiting = await jamie.call(getToday, { params });
    expect(waiting.pickups.map((l) => l.number)).toEqual([dana.number]);
    expect(waiting.toShip.map((l) => l.town)).toEqual(["Chicago, IL"]);

    const wrong = await jamie.ask(handOver, {
      params: { shop, number: dana.number },
      body: { proof: "code", code: "0000" },
    });
    expect(wrong.code).toBe("code_wrong");
    await jamie.call(handOver, { params: { shop, number: dana.number }, body: { proof: "name" } });
    const done = await jamie.call(getShopOrder, { params: { shop, number: dana.number } });
    expect(done).toMatchObject({ state: { is: "with_them" }, can: ["undo_hand_over", "still_here"] });
    expect(done.history.at(-1)).toMatchObject({ what: "handed_over", by: "Jamie", proof: "name" });
    await jamie.call(undoHandOver, { params: { shop, number: dana.number } });
    expect((await jamie.call(getShopOrder, { params: { shop, number: dana.number } })).state.is).toBe(
      "ready",
    );
  });

  it("stickers, labels, and the mail collects", async () => {
    const { number } = await buy("lee@example.com", "Lee Park", RWANDA, { ship: [shop] });
    await stage.given.until({ number, status: "roasted" });
    const jamie = await team("jamie");
    const stickers = await jamie.call(getStickers, { params, query: { roast: "2027-04-20" } });
    expect(stickers.stickers).toMatchObject([
      { called: "Lee P.", coffee: "Rwanda Nyamasheke", grind: "whole_bean", roastedOn: "2027-04-20" },
    ]);
    expect((await jamie.call(getStickers, { params, query: { order: number } })).stickers).toHaveLength(1);

    const [first] = (await jamie.call(listBoxes, { params })).boxes;
    expect(first).toMatchObject({
      number,
      state: { is: "to_print" },
      ounces: 14,
      cents: 550,
      paidBy: "customer",
    });
    await jamie.call(printLabels, { params, body: { boxes: [{ number, grams: 450 }] } });
    await stage.settle();
    const [printed] = (await jamie.call(listBoxes, { params })).boxes;
    expect(printed).toMatchObject({ state: { is: "printed", url: expect.any(String) }, grams: 450 });
    // Wednesday, because today is Tuesday.
    expect(await jamie.call(askToCollect, { params })).toEqual({ on: "2027-04-21", boxes: 1 });
    expect(await jamie.call(askToCollect, { params })).toEqual({ on: "2027-04-21", boxes: 1 });
    expect((await jamie.call(listBoxes, { params })).collect).toEqual({ on: "2027-04-21", boxes: 1 });
    await jamie.call(cancelLabel, { params: { shop, number } });
    expect((await jamie.call(listBoxes, { params })).boxes[0]).toMatchObject({ state: { is: "to_print" } });
  });

  it("only one coffee is done: the other goes into the next roast", async () => {
    const guji = await buy("dana@example.com", "Dana Kim");
    const rwanda = await buy("lee@example.com", "Lee Park", RWANDA);
    await stage.given.clock({ to: "2027-04-20T15:20:00Z" });
    const jamie = await team("jamie");
    const plan = await jamie.call(getRoast, { params: { shop, on: "2027-04-20" } });
    const done = plan.coffees.find((c) => c.name === "Ethiopia Guji Hambela");
    await jamie.call(markRoasted, {
      params: { shop, id: plan.id },
      body: { products: [done?.id ?? ""], others: { to: "next_roast", reason: "bad_batch" } },
    });
    expect((await jamie.call(getShopOrder, { params: { shop, number: guji.number } })).state.is).toBe(
      "roasted",
    );
    const moved = await jamie.call(getShopOrder, { params: { shop, number: rwanda.number } });
    expect(moved).toMatchObject({ roastOn: "2027-04-22", asks: { kind: "moved" } });
    await stage.settle();
    expect(await stage.mailsTo("lee@example.com")).toContain("roast_moved");
    const again = await jamie.call(getRoast, { params: { shop, on: "2027-04-20" } });
    expect(again.state.is).toBe("roasted");
    // A whole roast can only be moved by whoever leads the shop.
    const next = await jamie.call(getRoast, { params: { shop, on: "2027-04-22" } });
    const move = { params: { shop, id: next.id }, body: { on: "2027-04-23", reason: "repair" as const } };
    expect((await jamie.ask(moveRoast, move)).code).toBe("not_yours");
    expect(await (await team("mia")).call(moveRoast, move)).toEqual({ orders: 1 });
    expect((await jamie.call(getRoast, { params: { shop, on: "2027-04-23" } })).movedBefore).toBe(1);
  });

  it("orders by what has to happen, and by name", async () => {
    const dana = await buy("dana@example.com", "Dana Kim");
    await buy("lee@example.com", "Lee Park", RWANDA, { ship: [shop] });
    await stage.given.until({ number: dana.number, status: "ready" });
    await buy("nina@example.com", "Nina West");
    const jamie = await team("jamie");
    const open = await jamie.call(listShopOrders, { params, query: {} });
    expect(open.counts).toEqual({ open: 3, today: 0, next: 1, waiting: 1, to_ship: 1 });
    const found = await jamie.call(listShopOrders, { params, query: { q: "lee" } });
    expect(found.orders.map((o) => o.name)).toEqual(["Lee P."]);
    expect((await jamie.call(listShopOrders, { params, query: { show: "waiting" } })).orders).toHaveLength(1);
    expect((await jamie.call(listShopOrders, { params, query: { q: dana.number } })).orders).toHaveLength(1);
  });

  it("a shelf full of bags hides nobody who waits for a roast, and what is over comes by its time", async () => {
    const early: string[] = [];
    // One more than fits on a page of the list.
    for (let n = 1; n <= 21; n++) early.push((await buy(`early${n}@example.com`, `Early ${n}`)).number);
    const jamie = await team("jamie");
    await stage.given.clock({ to: "2027-04-20T15:20:00Z" });
    const plan = await jamie.call(getRoast, { params: { shop, on: "2027-04-20" } });
    await jamie.call(markRoasted, {
      params: { shop, id: plan.id },
      body: { products: plan.coffees.map((c) => c.id), others: null },
    });
    await stage.given.clock({ to: "2027-04-21T13:30:00Z" });
    await jamie.call(markReady, { params, body: { numbers: early } });
    const late = await buy("late@example.com", "Nina West");
    const list = async (show: "open" | "to_roast" | "done", before?: string) => {
      const page = await jamie.call(listShopOrders, {
        params,
        query: { show, ...(before ? { before } : {}) },
      });
      return { numbers: page.orders.map((o) => o.number), next: page.next };
    };
    // Bags on the shelf come first among all that is open. Their list has more than one page now.
    expect((await list("open")).numbers).not.toContain(late.number);
    expect(await list("to_roast")).toEqual({ numbers: [late.number], next: null });

    // All of them are picked up, and the one who ordered first comes last.
    await stage.given.clock({ to: "2027-04-21T15:14:00Z" });
    const [first = "", ...others] = early;
    for (const number of others)
      await jamie.call(handOver, { params: { shop, number }, body: { proof: "name" } });
    await stage.given.clock({ minutes: 5 });
    await jamie.call(handOver, { params: { shop, number: first }, body: { proof: "name" } });
    const page = await list("done");
    expect(page.numbers).toHaveLength(20);
    expect(page.numbers[0]).toBe(first);
    const rest = await list("done", page.next ?? "");
    expect(rest.next).toBeNull();
    expect([...page.numbers, ...rest.numbers].sort()).toEqual([...early].sort());
  });

  it("cannot make it, and a line to the customer", async () => {
    const { email, browser } = await stage.customer();
    const { number } = await buy(email, "Dana Kim");
    const jamie = await team("jamie");
    await jamie.call(cannotMake, {
      params: { shop, number },
      body: { reason: "other", note: "Our bag machine broke." },
    });
    expect(await browser.call(getOrder, { params: { number } })).toMatchObject({
      choice: { kind: "cannot_make", shopSays: "Our bag machine broke." },
    });
    expect((await jamie.call(getShopOrder, { params: { shop, number } })).asks).toMatchObject({
      kind: "cannot_make",
    });
    // Whoever only works there writes to nobody until the owner allows it.
    const line = { params: { shop, number }, body: { body: "Sorry about that, Dana!" } };
    expect((await jamie.ask(writeToCustomer, line)).code).toBe("not_yours");
    const mayWrite = async (b: Browser) => (await b.call(getWork, { params })).can.write;
    const ana = await team("ana");
    expect([await mayWrite(jamie), await mayWrite(ana)]).toEqual([false, true]);
    const { people } = await ana.call(getTeam, { params });
    const person = people.find((p) => p.name.startsWith("Jamie"))?.id ?? "";
    await ana.call(changePerson, { params: { shop, person }, body: { answersCustomers: true } });
    expect(await mayWrite(jamie)).toBe(true);
    const toUs = { params: { number }, body: { body: "The man at the counter scares me." } };
    await browser.call(writeAboutOrder, toUs);
    await jamie.call(writeToCustomer, line);
    await stage.settle();
    expect(await stage.mailsTo(email)).toContain("line_from_shop");
    // The shop never reads what somebody writes to us, and we still owe an answer to it.
    expect((await jamie.call(getShopOrder, { params: { shop, number } })).talk).toMatchObject([
      { author: "roastery", body: "Sorry about that, Dana!" },
    ]);
    const withUs = await browser.call(getTalk, { params: { number }, query: {} });
    expect(withUs).toMatchObject({ state: { is: "open" }, lines: [toUs.body] });
  });

  it("takes a break, and comes back by itself in the morning", async () => {
    const mia = await team("mia");
    await mia.call(pauseShop, { params, body: { until: "tomorrow", note: "We are catching up." } });
    expect(await mia.call(getWork, { params })).toMatchObject({
      state: { is: "paused", until: "2027-04-16", note: "We are catching up." },
    });
    await stage.settle();
    expect(await stage.mailsTo("ana@bluedoorroasters.example")).toContain("orders_paused");
    await expect(buy("dana@example.com", "Dana Kim")).rejects.toThrow("shop_paused");
    const { id: roasteryId } = await mia.call(getWork, { params });
    await stage
      .browser()
      .call(joinWaitlist, { body: { about: "roastery_back", roasteryId, email: "waits@example.com" } });

    await stage.given.clock({ to: "2027-04-16T12:50:00Z" });
    expect((await mia.call(getWork, { params })).state.is).toBe("paused");
    await stage.given.clock({ to: "2027-04-16T13:05:00Z" });
    expect(await mia.call(getWork, { params })).toMatchObject({ state: { is: "open" } });
    expect(await stage.mailsTo("waits@example.com")).toEqual(["roaster_is_back"]);

    // Without a last day we ask once, after three days.
    await mia.call(pauseShop, { params, body: { until: null } });
    await stage.given.clock({ days: 4 });
    await stage.given.clock({ days: 4 });
    expect(
      (await stage.mailsTo("ana@bluedoorroasters.example")).filter((t) => t === "orders_paused"),
    ).toHaveLength(3);
    await mia.call(resumeShop, { params });
    expect((await mia.call(getWork, { params })).state.is).toBe("open");
  });

  it("a break ends on another day, and nobody reads in between that the shop is back", async () => {
    const mia = await team("mia");
    const { id: roasteryId } = await mia.call(getWork, { params });
    const pause = (until: string | null, note: string | null = null) =>
      mia.call(pauseShop, { params, body: { until, note } });
    const toOwner = async () =>
      (await stage.given.mails({ to: "ana@bluedoorroasters.example" }))
        .filter((m) => m.template === "orders_paused")
        .map((m) => m.subject);
    await pause("2027-04-21", "We move the roaster.");
    await stage
      .browser()
      .call(joinWaitlist, { body: { about: "roastery_back", roasteryId, email: "waits@example.com" } });
    const since = async () => {
      const { state } = await mia.call(getWork, { params });
      return state.is === "paused" ? state.since : null;
    };
    const first = await since();
    await stage.given.clock({ days: 2 });
    await pause("2027-04-23", "It takes a little longer.");
    await stage.settle();
    expect((await mia.call(getWork, { params })).state).toEqual({
      is: "paused",
      since: first,
      until: "2027-04-23",
      note: "It takes a little longer.",
    });
    expect(await toOwner()).toEqual(["Your break ends on Fri, Apr 23 now", "New orders are paused"]);
    // Another line for the customers is no news for the owner.
    await pause("2027-04-23", "Back on Friday!");
    await stage.settle();
    expect(await toOwner()).toHaveLength(2);
    await stage.given.clock({ to: "2027-04-21T14:00:00Z" });
    expect((await mia.call(getWork, { params })).state.is).toBe("paused");
    expect(await stage.mailsTo("waits@example.com")).toEqual([]);

    // Now it has no end at all. "Still paused?" counts from today, and not from the first day.
    await pause(null);
    await stage.settle();
    expect((await toOwner())[0]).toBe("Your break has no end now");
    await stage.given.clock({ days: 1 });
    expect(await toOwner()).toHaveLength(3);
    await stage.given.clock({ days: 3 });
    expect((await toOwner())[0]).toBe("Your orders are still paused");
    await mia.call(resumeShop, { params });
    await stage.settle();
    expect(await stage.mailsTo("waits@example.com")).toEqual(["roaster_is_back"]);
  });

  it("a test order goes through every step and never counts", async () => {
    const ana = await team("ana");
    const { number } = await ana.call(placeTestOrder, { params });
    expect(await ana.call(placeTestOrder, { params })).toEqual({ number });
    expect(await ana.call(getToday, { params })).toMatchObject({
      fresh: true,
      testOrder: number,
      next: { bags: 0 },
    });
    expect(await ana.call(getOrder, { params: { number } })).toMatchObject({
      isTest: true,
      state: { is: "in_a_roast", isOpen: true },
    });
    await stage.settle();
    await ana.call(roastTestOrder, { params: { shop, number } });
    await stage.settle();
    await ana.call(markReady, { params, body: { numbers: [number] } });
    await stage.settle();
    await ana.call(handOver, { params: { shop, number }, body: { proof: "name" } });
    await stage.settle();
    expect(await stage.mailsTo("ana@bluedoorroasters.example")).toEqual([
      "receipt",
      "shop_new_order",
      "just_roasted",
      "ready",
      "picked_up",
    ]);
    // She reads what a customer reads, and in each letter that it is a test. Nobody has paid.
    const letters = await stage.given.mails({ to: "ana@bluedoorroasters.example" });
    expect(letters.filter((m) => !m.subject.startsWith("Test: "))).toEqual([]);
    const textOf = (template: string) => letters.find((m) => m.template === template)?.text ?? "";
    expect(textOf("receipt")).toContain("This is a test order. Nothing was paid");
    expect(textOf("receipt")).not.toContain("Paid:");
    expect(textOf("shop_new_order")).toContain("You receive: Nothing. It is a test");
    expect(await stage.books(number)).toEqual({});
    await ana.call(removeTestOrder, { params: { shop, number } });
    expect((await ana.ask(getOrder, { params: { number } })).status).toBe(404);
    expect((await ana.call(getToday, { params })).testOrder).toBeNull();

    await ana.call(placeTestOrder, { params });
    await stage.given.clock({ days: 2 });
    expect((await ana.call(getToday, { params })).testOrder).toBeNull();
  });

  it("a shop that only sends boxes prints a label with “Test” on it, and nobody pays for it", async () => {
    await stage.world.change("roastery", { slug: shop }, { pickup_enabled: false });
    const ana = await team("ana");
    const { number } = await ana.call(placeTestOrder, { params });
    await ana.call(roastTestOrder, { params: { shop, number } });
    expect((await ana.call(getShopOrder, { params: { shop, number } })).can).toContain("print_label");
    const its = async () => (await ana.call(listBoxes, { params })).boxes.find((b) => b.number === number);
    expect(await its()).toMatchObject({ isTest: true, cents: 0, state: { is: "to_print" } });
    await ana.call(printLabels, { params, body: { boxes: [{ number }] } });
    await stage.settle();
    expect(await its()).toMatchObject({
      state: { is: "printed", url: "http://localhost:3000/test-label.png" },
    });
    expect(stage.outside.labels.bought).toEqual([]);
    expect(await stage.books(number)).toEqual({});
    // Nobody asks the mail for it, and it goes with its order.
    await stage.given.clock({ days: 1 });
    await ana.call(cancelLabel, { params: { shop, number } });
    await stage.settle();
    expect(await its()).toMatchObject({ state: { is: "to_print" } });
    await ana.call(removeTestOrder, { params: { shop, number } });
    expect(await its()).toBeUndefined();
  });

  it("a test order is removed while its email is on the way, and nothing breaks", async () => {
    const ana = await team("ana");
    const { number } = await ana.call(placeTestOrder, { params });
    const { mailbox } = stage.outside;
    const send = mailbox.send.bind(mailbox);
    mailbox.send = async (...email) => {
      const answer = await send(...email);
      mailbox.send = send;
      await ana.call(removeTestOrder, { params: { shop, number } });
      return answer;
    };
    await stage.settle();
    expect(stage.problems).toEqual([]);
    expect((await ana.call(getToday, { params })).testOrder).toBeNull();
    const { rows } = await sql`select order_id from message_sent where order_id is not null`.execute(
      stage.world.db,
    );
    expect(rows).toEqual([]);
  });

  it("a test order can be called off from both sides, and no money moves", async () => {
    const ana = await team("ana");
    const place = async () => (await ana.call(placeTestOrder, { params })).number;
    const own = async (number: string) => (await ana.call(getOrder, { params: { number } })).state.is;
    const first = await place();
    await ana.call(cancelOrder, { params: { number: first } });
    expect(await own(first)).toBe("cancelled");
    await ana.call(removeTestOrder, { params: { shop, number: first } });

    // "We cannot make this one", and nobody chooses until the time is over.
    const second = await place();
    await ana.call(cannotMake, { params: { shop, number: second }, body: { reason: "green_late" } });
    await stage.settle();
    const { choice } = await ana.call(getOrder, { params: { number: second } });
    await stage.world.db
      .updateTable("order_choice")
      .set({ answer_by: new Date(stage.outside.clock.now().getTime() + 60_000) })
      .execute();
    await stage.given.clock({ minutes: 15 });
    expect(choice?.kind).toBe("cannot_make");
    expect(await own(second)).toBe("refunded");
    for (const number of [first, second]) expect(await stage.books(number)).toEqual({});
    expect(stage.outside.payments.refunds).toEqual([]);
  });

  it("a problem: the shop sees it, pays or disagrees, and answers questions", async () => {
    const { email, browser } = await stage.customer();
    const { number } = await stage.given.order({ email, name: "Dana Kim", lines: [{ coffee: PINK }] });
    await stage.given.until({ number, status: "handed_over" });
    const theo = await team("theo");
    const at = { shop: "cedar-and-sons" };
    const report = await browser.call(reportProblem, {
      params: { number },
      body: { kind: "missing_bag", wants: "new_bag" },
    });
    expect(report.next).toBe("solved");
    const list = await theo.call(listShopProblems, { params: at });
    expect(list).toMatchObject({
      orders: 1,
      problems: [{ kind: "missing_bag", state: { is: "solved", given: "new_bag" }, onUs: false }],
    });
    const one = await theo.call(getShopProblem, { params: { ...at, id: report.reportId } });
    expect(one).toMatchObject({
      pays: "roastery",
      state: { is: "solved", given: "new_bag" },
      newBag: { mayTakeFromShelf: true },
      commissionBackCents: 420,
      disagreeBy: "2027-05-01",
    });
    await theo.call(fromShelf, { params: { ...at, number: one.newBag?.number ?? "" } });
    // It waits for no roast anymore, only to be set aside.
    expect(
      await theo.call(getShopOrder, { params: { ...at, number: one.newBag?.number ?? "" } }),
    ).toMatchObject({
      state: { is: "from_the_shelf" },
      roastOn: null,
      can: ["cannot_make", "mark_ready", "hand_over", "bag_wrong"],
    });
    // Taken once, so the page offers it no more.
    expect(await theo.call(getShopProblem, { params: { ...at, id: report.reportId } })).toMatchObject({
      newBag: { mayTakeFromShelf: false, roastOn: null },
    });
    await theo.call(disagreeWithProblem, {
      params: { ...at, id: report.reportId },
      body: { note: "We packed two bags." },
    });
    expect((await theo.call(listShopProblems, { params: at })).problems[0]?.state.is).toBe("disagreed");
    await theo.call(agreeWithProblem, { params: { ...at, id: report.reportId } });

    // Somebody whose name sounds the same picks up on that day, and somebody else with another one.
    const likes = await Promise.all(
      ["Dayna Webb", "Omar Diaz"].map((name) =>
        stage.given.order({ email: `${name.split(" ")[0]}@example.com`, name, lines: [{ coffee: PINK }] }),
      ),
    );
    const other = await stage.given.order({ email, name: "Dana Kim", lines: [{ coffee: PINK }] });
    for (const o of [...likes, other]) await stage.given.until({ number: o.number, status: "handed_over" });
    const asked = await browser.call(reportProblem, {
      params: { number: other.number },
      body: { kind: "given_to_someone_else" },
    });
    expect((await theo.call(getWork, { params: at })).waiting).toBe(1);
    const question = await theo.call(getShopProblem, { params: { ...at, id: asked.reportId } });
    expect(question.state.is).toBe("asks_shop");
    expect(question.question).toMatchObject({ handedOver: { by: "Theo", proof: "name" } });
    expect(question.question?.sameName).toEqual([
      { name: "Dayna W.", at: expect.any(String), isSame: false },
    ]);
    expect(question.items).toMatchObject([{ quantity: 1, look: { color: expect.any(String) } }]);
    await theo.call(answerShopQuestion, {
      params: { ...at, id: asked.reportId },
      body: { answer: "still_here" },
    });
    expect((await browser.call(getOrder, { params: { number: other.number } })).state.is).toBe("ready");

    await theo.call(addOwnProblem, {
      params: at,
      body: { place: "counter", on: "2027-04-16", kind: "wrong_grind", solvedWith: "sorry" },
    });
    const quality = await theo.call(getQuality, { params: at });
    expect(quality.kinds.reduce((n, k) => n + k.count, 0)).toBe(3);
    expect(quality.months).toHaveLength(6);
  });

  it("stops a batch, tells people, and ticks off the rest", async () => {
    const { email } = await stage.customer();
    const { number } = await buy(email, "Dana Kim");
    await stage.given.until({ number, status: "handed_over" });
    const jamie = await team("jamie");
    const look = await jamie.call(lookAtBatch, { params, query: {} });
    expect(look.chosen).toMatchObject({
      coffee: "Ethiopia Guji Hambela",
      roastedOn: "2027-04-20",
      bags: 1,
      people: 1,
      cents: null,
    });
    const { stopId, people } = await jamie.call(stopBatch, {
      params,
      body: {
        product: look.chosen?.product ?? "",
        roastedOn: "2027-04-20",
        kind: "quality",
        message: "It came out too dark. Sorry!",
      },
    });
    expect(people).toBe(1);
    await jamie.call(tickStopStep, {
      params: { shop, id: stopId, step: "shelf" },
      body: { done: true, note: "4 bags" },
    });
    const stop = await jamie.call(getShopStop, { params: { shop, id: stopId } });
    expect(stop).toMatchObject({ people: 1, read: 0, undecided: 1, refundCents: null });
    expect(stop.steps[0]).toMatchObject({ step: "shelf", done: true, by: "Jamie", note: "4 bags" });
    expect((await jamie.call(listShopProblems, { params })).stops).toHaveLength(1);
    await jamie.call(reopenBatch, { params: { shop, id: stopId } });
    expect((await jamie.call(getShopStop, { params: { shop, id: stopId } })).reopenedAt).not.toBeNull();
  });

  it("a box came back with damaged bags: we buy new ones, and the shop keeps its money", async () => {
    const { email, browser } = await stage.customer();
    const { number } = await buy(email, "Lee Park", RWANDA, { ship: [shop] });
    const jamie = await team("jamie");
    const damaged = { params: { shop, number } };
    await stage.given.until({ number, status: "shipped" });
    expect((await jamie.ask(boxDamaged, damaged)).code).toBe("too_late");
    await stage.given.box({ number, what: "returning", note: "Returned to sender" });
    await stage.given.box({ number, what: "returned" });
    const before = await stage.books(number);
    expect(await jamie.call(boxDamaged, damaged)).toEqual({ solvedWith: "new_bag" });
    expect((await jamie.ask(boxDamaged, damaged)).code).toBe("too_late");
    expect(await jamie.call(getShopOrder, { params: { shop, number } })).toMatchObject({
      state: { is: "never_had_it", instead: "new_bag", because: "never_left" },
      asks: null,
      newBags: [`${number}-B`],
      problems: [{ kind: "damaged_box", state: { is: "solved" } }],
    });
    // The shop keeps the money for the first bags, and we buy the new ones at its full price.
    expect(await stage.books(number)).toEqual({
      ...before,
      refund_expense: 2300,
      roastery_payable: (before.roastery_payable ?? 0) - 2300,
    });
    const mia = await team("mia");
    expect((await mia.call(getShopOrder, { params: { shop, number: `${number}-B` } })).money).toMatchObject({
      because: "new_bag",
      receiveCents: 2300,
    });
    await stage.settle();
    const letter = (await stage.given.mails({ to: email })).find((l) => l.template === "problem_solved");
    expect(letter?.text).toContain(
      "Your box came back to Blue Door, and the bag in it was damaged on the way.",
    );
    // They never had the first one.
    expect(letter?.text).not.toContain("Keep the first bag");
    expect((await browser.call(getOrder, { params: { number: `${number}-B` } })).state.is).toBe("in_a_roast");
  });

  it("the same with a wrong address, and nobody has named another one: the money goes back", async () => {
    const { email, browser } = await stage.customer();
    const { number } = await buy(email, "Lee Park", RWANDA, { ship: [shop] });
    await stage.given.until({ number, status: "shipped" });
    await stage.given.box({ number, what: "returning", note: "Address not complete" });
    await stage.given.box({ number, what: "returned" });
    const before = await stage.books(number);
    const jamie = await team("jamie");
    expect(await jamie.call(boxDamaged, { params: { shop, number } })).toEqual({ solvedWith: "refund" });
    // The shop keeps its money all the same.
    expect((await stage.books(number)).roastery_payable).toBe(before.roastery_payable);
    await stage.settle();
    const letter = (await stage.given.mails({ to: email })).find((l) => l.template === "refund");
    expect(letter?.text).toContain("and the bag in it was damaged on the way. Sorry about that!");
    expect(letter?.text).not.toContain("You told us");
    const page = await browser.call(getOrder, { params: { number } });
    expect(page).toMatchObject({
      state: { is: "refunded", bag: { is: "is_back" } },
      choice: null,
    });
    expect(page.refunds.map((r) => r.amountCents)).toEqual([page.money.totalCents]);
  });

  it("asks for the code, and takes a photo ID instead", async () => {
    const { number } = await buy("dana@example.com", "Dana Kim");
    await stage.given.until({ number, status: "ready" });
    await stage.given.change({ table: "roastery", where: { slug: shop }, set: { pickup_proof: "code" } });
    const jamie = await team("jamie");
    expect((await jamie.call(getToday, { params })).needsCode).toBe(true);
    const give = (body: Record<string, unknown>) =>
      jamie.ask(handOver, { params: { shop, number }, body: { proof: "name", ...body } });
    expect((await give({})).code).toBe("code_wrong");
    expect((await give({ idSeen: true })).status).toBe(200);
    const done = await jamie.call(getShopOrder, { params: { shop, number } });
    expect(done.history.at(-1)).toMatchObject({ what: "handed_over", proof: "name", note: "Photo ID" });
  });
});
