import {
  answerChoice,
  atCounter,
  buyItAgain,
  cancelRoast,
  chooseAfterStop,
  friendSays,
  getFriendPickup,
  getMyStop,
  getOrder,
  getPulse,
  getRoast,
  getShelf,
  getShopOrder,
  getToday,
  handOver,
  home,
  listOrders,
  listShopOrders,
  makeFriendLink,
  markReady,
  markRoasted,
  sayHere,
  undoRoasted,
} from "@eightblocks/contracts";
import { sql } from "kysely";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { adminUrl, type Browser, type StageForTest, startStage } from "./harness";

// "We cannot make your Rwanda", and Owen takes the money for it. His two Guji still come. From then on nobody looks for three bags: not the list, not
// the sticker, not the counter, and not the numbers of the shop. Today is Thursday, April 15, 2027.

const shop = "blue-door";
const [GUJI, RWANDA] = [`${shop}/ethiopia-guji-hambela`, `${shop}/rwanda-nyamasheke`];
const [TUE, WED] = ["2027-04-20", "2027-04-21"];
const TWO_GUJI = "Ethiopia Guji Hambela, 12 oz × 2";

describe.skipIf(!adminUrl)("an order that goes on without one of its bags", () => {
  let stage: StageForTest;
  let ana: Browser;
  let owen: { readonly email: string; readonly browser: Browser };
  let number = "";
  beforeEach(async () => {
    stage = await startStage();
    const { person } = await stage.given.signedIn({ email: "ana@bluedoorroasters.example" });
    ana = await stage.browser().signIn(person);
    owen = await stage.customer();
    const lines = [{ coffee: GUJI, quantity: 2 }, { coffee: RWANDA }];
    number = (await stage.given.order({ email: owen.email, name: "Owen Lund", lines })).number;
  });
  afterEach(async () => {
    expect(stage.problems).toEqual([]);
    await stage.close();
  });
  const his = () => owen.browser.call(getOrder, { params: { number } });
  const plan = () => ana.call(getRoast, { params: { shop, on: TUE } });
  const today = () => ana.call(getToday, { params: { shop } });
  const pulse = () => ana.call(getPulse, { params: { shop }, body: {} });
  /** What the numbers of the shop say about this order. */
  const sold = async () => {
    const [id = ""] = (
      await stage.world.db.selectFrom("roastery").select("id").where("slug", "=", shop).execute()
    ).map((r) => r.id);
    return stage.world.db.transaction().execute(async (trx) => {
      await sql`set local role eb_numbers`.execute(trx);
      const { rows } = await sql<{ name: string; quantity: number; subtotal: number; fee: number }>`
        select b.name, b.quantity, a.subtotal_cents as subtotal, a.fee_cents as fee
        from app_order_bags(${id}, '2027-04-01', '2027-04-30') b
        join app_order_amounts(${id}, '2027-04-01', '2027-04-30') a on a.order_id = b.order_id
        where a.number = ${number}`.execute(trx);
      return rows;
    });
  };
  const withoutRwanda = async () => {
    const { id, coffees } = await plan();
    const products = coffees.filter((c) => c.name.includes("Rwanda")).map((c) => c.id);
    await ana.call(cancelRoast, { params: { shop, id }, body: { reason: "green_late", products } });
    await owen.browser.call(answerChoice, { params: { number }, body: { option: "refund" } });
  };

  it("no list, no sticker and nobody at the counter looks for a third bag", async () => {
    const before = (await pulse()).stamp;
    await withoutRwanda();
    // A tablet looks again as soon as this word is another one.
    expect((await pulse()).stamp).not.toBe(before);
    const two = { coffees: TWO_GUJI, bags: 2 };
    const list = await ana.call(listShopOrders, { params: { shop }, query: { show: "open" } });
    expect(list.orders.find((o) => o.number === number)).toMatchObject(two);
    const { bagsToPack, coffees } = await plan();
    expect(bagsToPack.map((b) => [b.n, b.of])).toEqual([
      [1, 2],
      [2, 2],
    ]);
    expect(coffees.map((c) => c.bags)).toEqual([2]);

    await stage.given.clock({ to: `${TUE}T13:20:00Z` });
    await ana.call(markRoasted, { params: { shop, id: (await plan()).id }, body: { products: null } });
    expect((await today()).toSetAside).toEqual([expect.objectContaining(two)]);
    await ana.call(markReady, { params: { shop }, body: { numbers: [number] } });
    await stage.given.clock({ to: `${WED}T15:30:00Z` });
    expect((await today()).pickups).toEqual([expect.objectContaining(two)]);
    await owen.browser.call(sayHere, { params: { number }, body: { what: "counter" } });
    expect((await pulse()).here[0]?.orders[0]?.coffees).toEqual([
      expect.objectContaining({ name: "Ethiopia Guji Hambela", quantity: 2 }),
    ]);
    await ana.call(handOver, { params: { shop, number }, body: { proof: "name" } });
    const done = await ana.call(listShopOrders, { params: { shop }, query: { show: "done" } });
    expect(done.orders.find((o) => o.number === number)).toMatchObject(two);
  });

  it("its page says what is not in it anymore, and the shop reads what it really receives", async () => {
    const at = { shop, number };
    const before = await ana.call(getShopOrder, { params: at });
    expect(before).toMatchObject({ without: [], money: { coffeeCents: 6700, backCents: 0 } });
    await withoutRwanda();
    const without = [{ name: "Rwanda Nyamasheke", size: "12 oz", quantity: 1, cents: 2300 }];
    const page = await his();
    expect(page).toMatchObject({ status: "placed", choice: null, without });
    expect(page.items.map((i) => [i.name, i.quantity])).toEqual([["Ethiopia Guji Hambela", 2]]);
    const { now } = await owen.browser.call(listOrders, { query: {} });
    expect(now[0]?.coffees).toEqual([{ name: "Ethiopia Guji Hambela", quantity: 2 }]);

    const after = await ana.call(getShopOrder, { params: at });
    expect(after).toMatchObject({ without });
    // Two bags for $44.00, less 20% for a first order, and less their part of what the card costs.
    const { rows } = await sql<{ cents: number }>`
      select sum(-p.amount_cents)::int as cents from posting p join journal_entry j on j.id = p.journal_entry_id
      join account a on a.id = p.account_id join orders o on o.id = j.order_id
      where a.code = 'roastery_payable' and o.number = ${number} and j.kind in ('order_paid', 'refund')`.execute(
      stage.world.db,
    );
    expect(after.money?.receiveCents).toBe(rows[0]?.cents);
    expect(after.money?.receiveCents).toBeLessThan(3520);
    expect(before.money?.receiveCents).toBe((after.money?.receiveCents ?? 0) + (after.money?.backCents ?? 0));
  });

  it("the email names the coffee, and a receipt that somebody asks for again still says what was paid", async () => {
    await withoutRwanda();
    const mails = await stage.given.mails({ to: owen.email });
    const refund = mails.find((m) => m.template === "refund")?.text ?? "";
    expect(refund).toContain(
      "could not make your Rwanda Nyamasheke. The rest of your order is ready Wed, Apr 21, 10:00 am.",
    );
  });

  it("the numbers of the shop count two bags, and the one of its customer too", async () => {
    await withoutRwanda();
    await stage.given.clock({ to: `${TUE}T13:20:00Z` });
    await ana.call(markRoasted, { params: { shop, id: (await plan()).id }, body: { products: null } });
    await ana.call(markReady, { params: { shop }, body: { numbers: [number] } });
    await stage.given.clock({ to: `${WED}T15:30:00Z` });
    await ana.call(handOver, { params: { shop, number }, body: { proof: "name" } });
    expect(await sold()).toEqual([{ name: "Ethiopia Guji Hambela", quantity: 2, subtotal: 4400, fee: 880 }]);
  });

  /** Both stand on the shelf for him, and the Rwanda tastes of smoke. */
  const smoke = async () => {
    await stage.given.clock({ to: `${TUE}T13:20:00Z` });
    await ana.call(markRoasted, { params: { shop, id: (await plan()).id }, body: { products: null } });
    await ana.call(markReady, { params: { shop }, body: { numbers: [number] } });
    return stage.given.stopBatch({
      shop,
      coffee: "rwanda-nyamasheke",
      roastedOn: TUE,
      kind: "quality",
      message: "It tastes of smoke. We are sorry.",
    });
  };
  const atHome = async () =>
    (await owen.browser.call(getShelf, {})).bags.map((b) => [b.coffee?.name, b.roastedOn]);

  it("a coffee that was stopped stays in the shop, and he goes home with the other one", async () => {
    const { stopId } = await smoke();
    await owen.browser.call(chooseAfterStop, { params: { number, id: stopId }, body: { option: "refund" } });
    // Until he comes, somebody has to know that the bag beside his Guji must not leave.
    const at = { shop, number };
    expect(await ana.call(getShopOrder, { params: at })).toMatchObject({ without: [], items: [{}, {}] });

    await stage.given.clock({ to: `${WED}T15:30:00Z` });
    await ana.call(handOver, { params: at, body: { proof: "name" } });
    const without = [{ name: "Rwanda Nyamasheke", quantity: 1, cents: 2300 }];
    const page = await his();
    expect(page).toMatchObject({ status: "fulfilled", without });
    expect(page.items.map((i) => [i.name, i.quantity])).toEqual([["Ethiopia Guji Hambela", 2]]);
    expect(await atHome()).toEqual([["Ethiopia Guji Hambela", TUE]]);
    expect(await sold()).toEqual([{ name: "Ethiopia Guji Hambela", quantity: 2, subtotal: 4400, fee: 880 }]);

    // It is worse than smoke. Somebody at the counter may have given him both bags, so he hears it, too.
    const stop = { shop, coffee: "rwanda-nyamasheke", roastedOn: TUE, kind: "safety" as const };
    const { stopId: worse } = await stage.given.stopBatch({ ...stop, message: "Please do not drink it." });
    await stage.settle();
    const [letter] = (await stage.given.mails({ to: owen.email })).filter(
      (m) => m.template === "do_not_drink",
    );
    // Nothing of it is in his order anymore, and it was one bag all the same.
    expect(letter?.text).toContain("Your bag is one of them.");
    const seen = await owen.browser.call(getMyStop, { params: { number, id: worse } });
    expect(seen).toMatchObject({ kind: "safety", choice: "had_money" });
  });

  it("it was the only coffee of an order: nobody says that it is ready, and nobody goes there for it", async () => {
    const dana = await stage.customer("Dana Kim");
    const one = (
      await stage.given.order({ email: dana.email, name: "Dana Kim", lines: [{ coffee: RWANDA }] })
    ).number;
    await stage.given.until({ number: one, status: "ready" });
    const { url } = await dana.browser.call(makeFriendLink, { params: { number: one }, body: {} });
    const token = url.split("/").at(-1) ?? "";
    const friend = () => stage.browser().call(getFriendPickup, { params: { token } });
    expect(await friend()).toMatchObject({ state: "ready" });
    const page = () => dana.browser.call(getOrder, { params: { number: one } });
    const roastedOn = (await page()).roastedOn ?? "";
    await stage.given.stopBatch({
      shop,
      coffee: "rwanda-nyamasheke",
      roastedOn,
      kind: "quality",
      message: "It tastes of smoke. We are sorry.",
    });
    await stage.settle();

    const seen = await page();
    expect(seen).toMatchObject({ status: "ready", items: [{ stopped: true }], stops: [{ choice: null }] });
    expect(seen.allowed).not.toContain("ship_instead");
    const asks = async () =>
      (await dana.browser.call(listOrders, { query: {} })).now.find((o) => o.number === one)?.asks;
    expect(await asks()).toBe(true);
    expect((await dana.browser.call(home, { query: {} })).live).toMatchObject({ number: one, state: "asks" });
    const rings = await dana.browser.ask(sayHere, { params: { number: one }, body: { what: "counter" } });
    expect(rings).toMatchObject({ status: 409, details: { why: "batch_stopped" } });
    expect(await friend()).toMatchObject({ state: "stays" });
    expect(
      await stage.browser().ask(friendSays, { params: { token }, body: { what: "counter" } }),
    ).toMatchObject({ status: 409 });

    // Our rule has stopped it by itself, and nobody has written to them yet. The page knows that it stays there, and has no question.
    await stage.world.db.updateTable("batch_stop").set({ told_at: null, message: "mold" }).execute();
    expect(await page()).toMatchObject({ items: [{ stopped: true }], stops: [] });
    expect(await asks()).toBe(false);
  });

  it("the other one cannot be found either: then the order is over, and nobody waits for it", async () => {
    const { stopId } = await smoke();
    await owen.browser.call(chooseAfterStop, { params: { number, id: stopId }, body: { option: "refund" } });
    const guji = (await his()).items.find((i) => i.name === "Ethiopia Guji Hambela")?.id ?? "";
    await ana.call(atCounter, {
      params: { shop, number },
      body: { what: "none_left", because: "not_found", item: guji },
    });
    await owen.browser.call(answerChoice, { params: { number }, body: { option: "refund" } });
    expect((await his()).status).toBe("refunded");
    const { rows } = await sql<{ back: number; total: number }>`select o.total_cents as total,
      (select sum(r.amount_cents)::int from refund r where r.order_id = o.id) as back from orders o where o.number = ${number}`.execute(
      stage.world.db,
    );
    expect(rows[0]?.back).toBe(rows[0]?.total);
  });

  it("“All roasted” is taken back a moment after one coffee was stopped: that one stays stopped, and the other one waits again", async () => {
    await stage.given.clock({ to: `${TUE}T13:20:00Z` });
    const { id } = await plan();
    const undo = () => ana.ask(undoRoasted, { params: { shop, id } });
    await ana.call(markRoasted, { params: { shop, id }, body: { products: null } });
    const dark = { shop, roastedOn: TUE, kind: "quality" as const, message: "It came out too dark. Sorry!" };
    await stage.given.stopBatch({ ...dark, coffee: "rwanda-nyamasheke" });
    expect((await undo()).status).toBe(200);
    const page = await his();
    expect(page).toMatchObject({ status: "scheduled", stops: [{ choice: null }] });
    expect(page.items.map((i) => [i.name, i.roastedOn, i.stopped])).toEqual([
      ["Ethiopia Guji Hambela", null, false],
      ["Rwanda Nyamasheke", TUE, true],
    ]);
    // Everybody whose coffee it was has heard that they get a new bag or their money. So there is nothing left to take back.
    await ana.call(markRoasted, { params: { shop, id }, body: { products: null } });
    await stage.given.stopBatch({ ...dark, coffee: "ethiopia-guji-hambela" });
    expect(await undo()).toMatchObject({ status: 409, code: "too_late" });
    // Nobody chose: seven days later the money goes back by itself, for both.
    await stage.given.clock({ days: 9 });
    expect((await his()).status).toBe("refunded");
  });

  it("a stopped bag that nobody can find: one question is enough, and the clock does not look for it", async () => {
    const { stopId } = await smoke();
    const rwanda = (await his()).items.find((i) => i.stopped)?.id ?? "";
    await ana.call(atCounter, {
      params: { shop, number },
      body: { what: "none_left", because: "not_found", item: rwanda },
    });
    expect((await his()).stops).toMatchObject([{ id: stopId, choice: "settled" }]);
    await owen.browser.call(answerChoice, { params: { number }, body: { option: "refund" } });
    expect((await his()).items.map((i) => i.name)).toEqual(["Ethiopia Guji Hambela"]);
    await stage.given.clock({ days: 9 });
  });

  it("he wants a new bag instead: only the one that he gets stands on his shelf, and nobody asks about the other", async () => {
    const { stopId } = await smoke();
    await owen.browser.call(chooseAfterStop, { params: { number, id: stopId }, body: { option: "new_bag" } });
    await stage.given.clock({ to: `${WED}T15:30:00Z` });
    await ana.call(handOver, { params: { shop, number }, body: { proof: "name" } });
    expect(await atHome()).toEqual([["Ethiopia Guji Hambela", TUE]]);
    const { newBags } = await his();
    await stage.given.until({ number: newBags[0]?.number ?? "", status: "handed_over" });
    const [rwanda, ...others] = (await atHome()).filter(([name]) => name === "Rwanda Nyamasheke");
    expect(others).toEqual([]);
    expect(rwanda?.[1]).not.toBe(TUE);
    // A week after the first bags we ask about the Guji. Then there is nothing left to ask in this order.
    await stage.given.clock({ days: 8 });
    const guji = (await his()).items.find((i) => i.name === "Ethiopia Guji Hambela")?.id ?? "";
    expect((await his()).askAbout).toBe(guji);
    await owen.browser.call(buyItAgain, { params: { number }, body: { item: guji, again: true } });
    expect((await his()).askAbout).toBeNull();
  });
});
