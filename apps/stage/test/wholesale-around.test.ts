import {
  askForCopy,
  cancelRoast,
  deleteAccount,
  getCash,
  getOurDay,
  getOurMenu,
  getOurMoney,
  getPayouts,
  getPayoutYear,
  getRoast,
  getSalesTax,
  getStatement,
  getWholesaleWeek,
  keepTeamPhone,
  listBusinessAccounts,
  listBusinessBills,
  listOurBusinesses,
  listWholesaleBills,
  lookAtBatch,
  lookAtCompanyInvite,
  lookAtLeaving,
  markRoasted,
  moveRoast,
  openCopy,
  payBusinessBill,
  placeBusinessOrder,
  priceSheet,
  reopenOurStop,
  sendTaps,
  setCityRule,
  setExtra,
  sortRoast,
  stopBatch,
  typeWholesaleOrder,
  undoRoasted,
  type WaitingTap,
  wholesaleWentOut,
} from "@eightblocks/contracts";
import { sql } from "kysely";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { adminUrl, type Browser, type StageForTest, startStage } from "./harness";

// What businesses that buy 5 lb bags change in the rest of a shop (docs/WHOLESALE.md): its roast plan, its numbers, its payouts,
// a stopped batch. And what one of us sees. Today is Thursday, April 15, 2027, 9:12 am.

const SAM = "sam@fullertonstudio.example";
const HOUSE = "House Espresso";
const shop = { shop: "blue-door" };
const studio = { company: "fullerton-studio" };
/** 5 lb in grams. */
const BAG = 2268;

describe.skipIf(!adminUrl)("around the businesses of a shop", () => {
  let stage: StageForTest;
  beforeEach(async () => {
    stage = await startStage();
  });
  afterEach(async () => {
    expect(stage.problems).toEqual([]);
    await stage.close();
  });
  const at = (to: string) => stage.given.clock({ to });
  const signIn = async (email: string): Promise<Browser> =>
    stage.browser().signIn((await stage.given.signedIn({ email })).person);
  const mail = async (to: string, template: string) => {
    const found = (await stage.given.mails({ to })).find((m) => m.template === template);
    if (!found) throw new Error(`No ${template} to ${to}`);
    return found;
  };
  const rows = async <T>(query: ReturnType<typeof sql<T>>): Promise<T[]> =>
    (await query.execute(stage.world.db)).rows;
  /** Fullerton Studio, an office that found Blue Door here. */
  const office = async () => {
    await stage.given.suppliers();
    await stage.given.company({ email: SAM, name: "Fullerton Studio", at: ["blue-door"] });
    return stage.given.accountOf({ company: "fullerton-studio" });
  };

  describe("the state in the designs", () => {
    beforeEach(async () => {
      await stage.given.wholesale();
    });

    it("has every account with what it usually takes, how it pays, and what it owes", async () => {
      const ana = await stage.team("ana");
      const { accounts, asks } = await ana.call(listBusinessAccounts, { params: shop });
      expect(accounts.map((a) => [a.name, a.state, a.broughtBy, a.owesCents])).toEqual([
        // Whoever waits for an answer stands first.
        ["Lake Shore Books", { is: "asked" }, "eightblocks", 0],
        ["Corner Table Cafe", { is: "open", pays: "delivery", payDays: 30 }, "roastery", 5 * 42_600],
        ["Fullerton Studio", { is: "open", pays: "here", payDays: null }, "eightblocks", 6293],
        ["Oak Table Cafe", { is: "open", pays: "delivery", payDays: 15 }, "roastery", 2 * 12_000 + 13_300],
        ["West Loop Gallery", { is: "open", pays: "here", payDays: null }, "eightblocks", 0],
      ]);
      expect(accounts.map((a) => a.usual)).toEqual([
        [],
        [{ pounds: 35, everyWeeks: 1 }],
        [{ pounds: 5, everyWeeks: 2 }],
        [
          { pounds: 10, everyWeeks: 1 },
          { pounds: 10, everyWeeks: 1 },
        ],
        [],
      ]);
      expect(asks.map((o) => [o.company.name, o.kind])).toEqual([
        ["Lake Shore Books", "order"],
        ["West Loop Gallery", "event"],
      ]);
    });

    it("lists the invoices with the late ones first", async () => {
      const ana = await stage.team("ana");
      const { bills } = await ana.call(listWholesaleBills, { params: shop });
      expect(bills.map((b) => [b.company, b.totalCents, b.dueOn, b.state]).slice(0, 3)).toEqual([
        ["Corner Table Cafe", 42_600, "2027-04-11", { is: "late", days: 4, stopsOrders: false }],
        ["Oak Table Cafe", 12_000, "2027-04-17", { is: "on_its_way" }],
        ["Corner Table Cafe", 42_600, "2027-04-18", { is: "due" }],
      ]);
      expect(bills.map((b) => b.state.is)).toEqual([
        "late",
        "on_its_way",
        ...Array.from({ length: 6 }, () => "due"),
        "grows",
        "paid",
      ]);
    });

    it("puts the bags for businesses into the roast plan, and a blend of one account beside the coffees", async () => {
      const jamie = await stage.team("jamie");
      const plan = await jamie.call(getRoast, { params: { ...shop, on: "2027-04-22" } });
      const of = (name: string) => plan.coffees.find((c) => c.name === name);
      expect(of(HOUSE)).toMatchObject({ businessGrams: 7 * BAG, isBlend: false });
      expect(of("Brazil Cerrado")).toMatchObject({ businessGrams: 3 * BAG });
      const house = of(HOUSE);
      expect(house?.grams).toBe(
        (house?.hereGrams ?? 0) +
          7 * BAG +
          (house?.extra.website ?? 0) +
          (house?.extra.wholesale ?? 0) +
          (house?.extra.shelf ?? 0),
      );
      expect(plan.coffees.filter((c) => c.isBlend)).toEqual([]);

      // Corner Table takes its own blend as well. It has its own row, and no coffee of the shop stands behind it.
      const ana = await stage.team("ana");
      const id = await stage.given.accountOf({ company: "corner-table-cafe" });
      const rowId = await stage.given.row({ coffee: "Corner Table Blend" });
      await ana.call(typeWholesaleOrder, { params: { ...shop, id }, body: { lines: [{ rowId, bags: 2 }] } });
      const next = await jamie.call(getRoast, { params: { ...shop, on: "2027-04-20" } });
      expect(next.coffees.filter((c) => c.isBlend)).toMatchObject([
        { name: "Corner Table Blend", businessGrams: 2 * BAG, grams: 2 * BAG, orders: 0, bags: 0 },
      ]);

      // Somebody weighs and roasts it like the others, and it can come first. What it loses is in no roast log.
      const blend = next.coffees.find((c) => c.isBlend)?.id ?? "";
      const others = next.coffees.filter((c) => !c.isBlend).map((c) => c.id);
      await stage.given.clock({ to: "2027-04-20T10:00:00-05:00" });
      let n = 0;
      const tap = async (t: object) => {
        const id = `0c9f7f0e-3f2a-4c56-9d0c-${String(++n).padStart(12, "5")}`;
        const taps = [{ ...t, id, ago: 0, roast: next.id }] as unknown as WaitingTap[];
        return (await jamie.call(sendTaps, { params: shop, body: { taps } })).taps[0]?.state;
      };
      const now = async () => {
        const plan = await jamie.call(getRoast, { params: { ...shop, on: "2027-04-20" } });
        return { is: plan.state.is, first: plan.coffees[0]?.id, its: plan.coffees.find((c) => c.isBlend) };
      };
      const one = { product: blend, number: 1 };
      expect(await tap({ what: "batch_in", ...one, greenLb: 12 })).toBe("done");
      expect((await now()).its?.done).toMatchObject([{ number: 1, state: "in_work", by: "Jamie" }]);
      const weigh = { what: "weigh", ...one, greenLb: 12, roastedLb: 10.2, note: null, because: null };
      expect(await tap(weigh)).toBe("done");
      expect((await now()).its?.done).toMatchObject([{ state: "weighed", roastedGrams: 4627 }]);
      expect(await tap({ what: "batch_out", ...one })).toBe("done");
      expect(await tap({ what: "batch_in", ...one, greenLb: null })).toBe("done");
      expect((await now()).its?.done).toMatchObject([{ state: "checked", greenGrams: null }]);
      await jamie.call(sortRoast, { params: shop, body: { products: [blend, ...others] } });
      expect((await now()).first).toBe(blend);
      const all = { what: "roasted", products: [blend, ...others], on: "2027-04-20" };
      expect(await tap(all)).toBe("done");
      expect(await now()).toMatchObject({ is: "roasted", its: { roasted: true } });
    });
  });

  describe("the evening before a roast", () => {
    const ANA = "ana@bluedoorroasters.example";
    const POUND = 453.59237;
    const phoneOf = async (b: Browser) =>
      b.call(keepTeamPhone, {
        body: { platform: "ios", token: "phone-of-ana-1234", timeZone: "America/Chicago" },
      });
    const shown = () => stage.outside.notices.shown.filter((n) => n.kind === "next_roast");

    it("the letter and the notice say what stands on the plan: with businesses, and what the shop has added", async () => {
      await stage.given.wholesale();
      const ana = await stage.team("ana");
      await phoneOf(ana);
      const seen = () => ana.call(getRoast, { params: { ...shop, on: "2027-04-22" } });
      await stage.given.order({
        email: "dana@example.com",
        lines: [{ coffee: "blue-door/house-espresso", quantity: 2 }],
      });
      const before = await seen();
      const product = before.coffees.find((c) => c.name === HOUSE)?.id ?? "";
      await ana.call(setExtra, { params: { ...shop, id: before.id }, body: { product, shelf: 2268 } });
      await at("2027-04-21T23:05:00Z");
      const plan = await seen();
      const pounds = (of: (c: (typeof plan.coffees)[number]) => number) =>
        plan.coffees.reduce((n, c) => n + of(c), 0) / POUND;
      const letter = await mail(ANA, "before_roast");
      const bags = plan.coffees.reduce((n, c) => n + c.bags, 0);
      expect(letter.subject).toBe(`Tomorrow’s roast: ${bags} bags, ${pounds((c) => c.grams).toFixed(2)} lb`);
      expect(letter.text).toContain(
        `${pounds((c) => c.businessGrams).toFixed(2)} lb of it is for businesses and 5.00 lb is what you added yourself.`,
      );
      const notice = shown().at(-1);
      expect(notice?.title).toBe(
        `Thursday: ${bags} bags, ${pounds((c) => c.greenGrams).toFixed(1)} lb green`,
      );
      // "House Espresso", and "Guji Hambela" without its country.
      const first = plan.coffees[0]?.name.split(" ").slice(-2).join(" ");
      expect(notice?.body).toMatch(new RegExp(`Start with (.* )?${first}\\.$`));
    });
  });

  describe("the owner's numbers", () => {
    it("count what cafés and offices ordered here by themselves, with its tax and what is still to come", async () => {
      await stage.given.business();
      const account = await office();
      await stage.given.delivered({ account, on: "2027-03-09", lines: { [HOUSE]: 2 } });
      const cafe = await stage.given.ownAccount({
        name: "Corner Table Cafe",
        email: "orders@cornertable.example",
        certificateFrom: "2026-08-01",
      });
      await stage.given.delivered({ account: cafe.id, on: "2027-03-23", lines: { [HOUSE]: 1 } });
      const ana = await stage.team("ana");

      const tax = await ana.call(getSalesTax, { params: shop, query: {} });
      if (!tax.ready) throw new Error("No sales tax");
      expect(tax.from).toBe("2027-01-01");
      expect(tax.business).toEqual([
        { id: cafe.id, name: "Corner Table Cafe", sellsItOn: true, endsOn: "2029-08-01", bought: 6200 },
        { id: account, name: "Fullerton Studio", sellsItOn: false, endsOn: null, bought: 12_400 },
      ]);

      const cash = await ana.call(getCash, { params: shop });
      if (!cash.ready) throw new Error("No bank plan");
      expect(JSON.stringify(cash.now)).toContain("Corner Table Cafe");
    });
  });

  describe("the payout of a shop", () => {
    it("brings its part of a paid invoice, and the year counts what the business paid", async () => {
      const account = await office();
      await stage.given.delivered({ account, on: "2027-04-09", lines: { [HOUSE]: 1 } });
      const sam = await signIn(SAM);
      const { bills } = await sam.call(listBusinessBills, { params: studio });
      const number = bills[0]?.number ?? "";
      const paid = await sam.call(payBusinessBill, {
        params: { ...studio, number },
        body: { cardToken: "card_4242424242424242", totalCents: 6293 },
      });
      expect(paid).toMatchObject({ status: "paid" });
      // $62.00, less 10% for us and the fee of the card: 2.9% and 30 cents of $62.93.
      const gets = 6200 - 620 - (182 + 30);
      const ana = await stage.team("ana");
      expect((await ana.call(getPayouts, { params: shop, query: {} })).next).toMatchObject({ cents: gets });
      const mike = await stage.us();
      expect((await mike.call(getOurDay, {})).running.payouts).toMatchObject({ ready: 1, cents: gets });

      await at("2027-04-21T11:05:00Z");
      expect(stage.outside.payouts.sent).toMatchObject([{ accountId: "acct_blue-door", amount: gets }]);
      const { payouts } = await ana.call(getPayouts, { params: shop, query: {} });
      const s = await ana.call(getStatement, { params: { ...shop, id: payouts[0]?.id ?? "" } });
      expect(s.others).toEqual([{ on: "2027-04-15", number, what: "invoice", cents: gets }]);
      // No label and no refund: it has a name of its own, on the page and in the letter.
      expect(s.payout).toMatchObject({ orders: 0, businessesCents: gets, otherCents: 0, cents: gets });
      await at("2027-04-21T15:05:00Z");
      const letter = (await stage.given.mails({ to: "ana@bluedoorroasters.example" })).find(
        (m) => m.template === "payout_sent",
      );
      expect(letter?.text).toContain("Invoices that businesses paid, less our part: $53.68");
      expect(letter?.text).not.toContain("Coffee sold");
      expect(letter?.text).not.toContain("Labels");
      const year = await ana.call(getPayoutYear, { params: { ...shop, year: 2027 } });
      expect(year.months.find((m) => m.month === "2027-04")).toMatchObject({
        grossCents: 6293,
        businessesCents: gets,
        otherCents: 0,
      });
    });
  });

  describe("a roast that changes", () => {
    const TUE = "2027-04-20";
    const plan = (b: Browser, on: string) => b.call(getRoast, { params: { ...shop, on } });
    /** Ten pounds of Guji for a café in Tuesday's roast, and a Rwanda for Lee. */
    const tuesday = async () => {
      const id = await office();
      const rowId = await stage.given.row({ coffee: "Ethiopia Guji Hambela" });
      const ana = await stage.team("ana");
      await ana.call(typeWholesaleOrder, {
        params: { ...shop, id },
        body: { lines: [{ rowId, bags: 2 }] },
      });
      const lines = [{ coffee: "blue-door/rwanda-nyamasheke" }];
      await stage.given.order({ email: "lee@example.com", name: "Lee Park", lines });
      const roast = await plan(ana, TUE);
      const guji = roast.coffees.find((c) => c.name.includes("Guji"))?.id ?? "";
      return { ana, guji, params: { ...shop, id: roast.id } };
    };
    const moved = async () =>
      (await stage.given.mails({ to: SAM })).filter((m) => m.template === "business_moved");
    type Call = Awaited<ReturnType<typeof tuesday>>;
    const some = ({ ana, guji, params }: Call, to: "later_today" | "next_roast") =>
      ana.call(markRoasted, { params, body: { products: [guji], others: { to, reason: "bad_batch" } } });

    it.each<[string, (c: Call) => Promise<unknown>]>([
      ["goes into the next one", (c) => some(c, "next_roast")],
      [
        "is roasted tomorrow",
        async (c) => {
          await some(c, "later_today");
          await c.ana.call(moveRoast, { params: c.params, body: { on: "2027-04-21", reason: "repair" } });
        },
      ],
      [
        "is called off",
        async (c) => {
          await some(c, "later_today");
          await c.ana.call(cancelRoast, { params: c.params, body: { reason: "repair" } });
        },
      ],
    ])("one coffee is roasted, and the rest %s: a café with that one gets it on its day", async (_, rest) => {
      const call = await tuesday();
      await at(`${TUE}T20:00:00Z`);
      await rest(call);
      await stage.given.clock({ minutes: 11 });
      expect(await moved()).toEqual([]);
      expect(await plan(call.ana, TUE)).toMatchObject({ state: { is: "roasted" }, businessGrams: 2 * BAG });
      expect((await stage.given.mails({ to: "lee@example.com" })).at(0)?.template).toMatch(
        /roast_moved|cannot_make/,
      );
    });

    it("one coffee is only for the shop itself, and somebody ticks it: it stays with its day", async () => {
      const { ana, guji, params } = await tuesday();
      // No café wants it this week.
      await sql`update wholesale_order set status = 'cancelled', ended_at = now(), ended_by = 'company'`.execute(
        stage.world.db,
      );
      await ana.call(setExtra, { params, body: { product: guji, website: 4 * BAG } });
      await at(`${TUE}T20:00:00Z`);
      // The page of a bad batch finds it once it is roasted. What is only planned is no batch, or an owner in a hurry would stop that one.
      const bad = async () =>
        (await ana.call(lookAtBatch, { params: shop, query: { product: guji } })).chosen;
      expect((await bad())?.roastedOn).not.toBe(TUE);
      await some({ ana, guji, params }, "next_roast");
      const own = async (on: string) =>
        (await plan(ana, on)).coffees.find((c) => c.id === guji)?.extra.website;
      expect(await own(TUE)).toBe(4 * BAG);
      expect(await own("2027-04-22")).toBeUndefined();
      expect(await bad()).toMatchObject({ roastedOn: TUE, website: 4 * BAG });
    });

    it("a café has two coffees, and one is roasted: that one is in no other plan, and can be taken back", async () => {
      const { ana, guji, params } = await tuesday();
      const other = (await plan(ana, TUE)).coffees.find((c) => c.id !== guji)?.id ?? "";
      const added = await rows(sql<{ id: string }>`
        insert into wholesale_order_line (order_id, coffee_id, product_id, name, bags, grams, price_cents)
        select o.id, c.id, c.product_id, 'Honduras Marcala', 1, ${BAG}, 6000 from wholesale_order o, wholesale_coffee c
        join product p on p.id = c.product_id where p.slug = 'honduras-marcala' returning id::text`);
      expect([added.length, other]).toEqual([1, expect.any(String)]);
      await at(`${TUE}T20:00:00Z`);
      await some({ ana, guji, params }, "next_roast");
      const grams = async (on: string) =>
        (await plan(ana, on)).coffees.map((c) => [c.name.split(" ")[0], c.businessGrams, c.roasted]);
      const thursday = await grams("2027-04-22");
      expect(thursday).toContainEqual(["Honduras", BAG, false]);
      expect(thursday.find(([name]) => name === "Ethiopia")).toBeUndefined();
      expect(await grams(TUE)).toEqual([["Ethiopia", 2 * BAG, true]]);
      await ana.call(undoRoasted, { params });
      expect(await grams("2027-04-22")).toContainEqual(["Ethiopia", 2 * BAG, false]);
    });

    it("one that moves onto another takes the bags of cafés and those of the shop itself along", async () => {
      const { ana, guji, params } = await tuesday();
      await ana.call(setExtra, { params, body: { product: guji, website: 4 * BAG } });
      await ana.call(moveRoast, { params, body: { on: "2027-04-22", reason: "repair" } });
      await stage.given.clock({ minutes: 11 });
      const there = (await plan(ana, "2027-04-22")).coffees.find((c) => c.id === guji);
      expect(there).toMatchObject({ businessGrams: 2 * BAG, extra: { website: 4 * BAG } });
      expect((await moved()).map((m) => m.subject)).toEqual(["Your coffee from Blue Door comes Fri, Apr 23"]);
    });
  });

  describe("a batch that is stopped", () => {
    it("is told to every business that has it, and the shop reads who that is", async () => {
      await office();
      const sam = await signIn(SAM);
      const rowId = await stage.given.row({ coffee: HOUSE });
      const lines = [{ rowId, bags: 1 }];
      const { totalCents } = await sam.call(priceSheet, { params: studio, body: { lines } });
      const placed = await sam.call(placeBusinessOrder, { params: studio, body: { lines, totalCents } });
      const number = placed.orders[0]?.number ?? "";
      await at("2027-04-22T19:00:00Z");
      const jamie = await stage.team("jamie");
      const plan = await jamie.call(getRoast, { params: { ...shop, on: "2027-04-22" } });
      await jamie.call(markRoasted, { params: { ...shop, id: plan.id }, body: { products: null } });
      await at("2027-04-23T16:00:00Z");
      await jamie.call(wholesaleWentOut, { params: shop, body: { numbers: [number] } });
      await stage.given.clock({ minutes: 11 });

      const product = plan.coffees.find((c) => c.name === HOUSE)?.id ?? "";
      const batch = await jamie.call(lookAtBatch, {
        params: shop,
        query: { product, roasted: "2027-04-22" },
      });
      expect(batch.chosen).toMatchObject({ businesses: ["Fullerton Studio"], people: 0 });
      const { stopId } = await jamie.call(stopBatch, {
        params: shop,
        body: {
          product,
          roastedOn: "2027-04-22",
          kind: "safety",
          message: "A piece of metal may be in one of the bags.",
        },
      });
      const letter = await mail(SAM, "business_stopped");
      expect(letter.text).toContain("A piece of metal may be in one of the bags.");

      // Nothing was wrong. They have put the bags aside, so they hear it, too.
      const us = await stage.us("mike");
      await us.call(reopenOurStop, { params: { id: stopId }, body: { because: "The metal was from a pen" } });
      const good = await mail(SAM, "business_fine_again");
      expect(good.subject).toBe("The House Espresso from Blue Door is fine");
      expect(good.text).toContain("You can serve it.");
    });
  });

  describe("somebody who leaves", () => {
    it("ends the coffee of a business that nobody else orders for, and what it owes stays", async () => {
      const account = await office();
      await stage.given.delivered({ account, on: "2027-04-09", lines: { [HOUSE]: 1 } });
      await stage.given.regular({
        account,
        everyWeeks: 2,
        firstOn: "2027-04-22",
        lines: { [HOUSE]: 1 },
      });
      const sam = await signIn(SAM);
      await sam.call(askForCopy, {});
      const token = /account\/copy\/([^\s"<)]+)/.exec((await mail(SAM, "copy_of_data")).text)?.[1] ?? "";
      const copy = await sam.call(openCopy, { params: { token } });
      expect(copy.tables.find((t) => t.file === "businesses-you-order-for")?.rows).toEqual([
        ["Fullerton Studio", SAM, "2027-04-15", null, null],
      ]);
      expect((await sam.call(lookAtLeaving, {})).endsFor).toEqual([
        { slug: "fullerton-studio", name: "Fullerton Studio" },
      ]);
      await sam.call(deleteAccount, { body: { because: null } });

      const ana = await stage.team("ana");
      const { accounts } = await ana.call(listBusinessAccounts, { params: shop });
      expect(accounts).toMatchObject([{ name: "Fullerton Studio", usual: [], owesCents: 6293 }]);
      const week = await ana.call(getWholesaleWeek, { params: shop, query: { from: "2027-04-19" } });
      expect(week.orders).toEqual([]);

      // The invoice of the month still comes, and with its link somebody of the company gets in again.
      await at("2027-05-01T14:00:00Z");
      const bill = await mail(SAM, "business_bill");
      const link = /\/business\/join\/([^\s"<)]+)/.exec(bill.text)?.[1] ?? "";
      expect(await stage.browser().call(lookAtCompanyInvite, { params: { token: link } })).toMatchObject({
        company: "Fullerton Studio",
        state: { is: "open" },
      });
    });

    it("leaves a business alone that a colleague orders for", async () => {
      await office();
      await stage.world.run(sql`
        insert into company_member (company_id, user_id, joined_at)
        select c.id, u.id, now() from company c, auth_user u
        where c.slug = 'fullerton-studio' and u.email = 'ana@bluedoorroasters.example'`);
      const sam = await signIn(SAM);
      expect((await sam.call(lookAtLeaving, {})).endsFor).toEqual([]);
    });
  });

  describe("for us", () => {
    it("is one page with who owes us and whom to call, and the overview says it after two weeks", async () => {
      const account = await office();
      await stage.given.delivered({ account, on: "2027-04-09", lines: { [HOUSE]: 1 } });
      const mike = await stage.us();
      const before = await mike.call(listOurBusinesses, {});
      expect(before).toMatchObject({
        month: { coffeeCents: 6200, feeCents: 620, orders: 1 },
        // The month is not over, so nothing is due.
        unpaid: [],
        businesses: [
          {
            name: "Fullerton Studio",
            kind: "office",
            city: "Chicago",
            email: SAM,
            shops: ["Blue Door Roasters"],
            asked: 0,
            lastOutOn: "2027-04-09",
            coffeeCents: 6200,
          },
        ],
      });

      await at("2027-05-01T14:00:00Z");
      await at("2027-05-15T15:00:00Z");
      const again = await stage.us();
      const { unpaid } = await again.call(listOurBusinesses, {});
      expect(unpaid).toMatchObject([
        {
          company: { name: "Fullerton Studio", email: SAM, phone: null },
          cents: 6293,
          dueOn: "2027-05-01",
          state: { is: "late", days: 14, stopsOrders: true },
          cameBack: false,
          shops: [{ name: "Blue Door Roasters", cents: 6293 }],
        },
      ]);
      const { needs } = await again.call(getOurDay, {});
      expect(needs.filter((n) => n.kind === "unpaid_invoice")).toMatchObject([
        { ref: unpaid[0]?.number, name: "Fullerton Studio", cents: 6293 },
      ]);
      expect((await again.call(getOurMenu, {})).counts.businesses).toBe(1);
      expect(stage.outside.alarm.rang.some((a) => a.key.includes("unpaid_bill"))).toBe(true);
    });

    it("counts toward the line of the state what an office buys through us, and not what a café sells on", async () => {
      const account = await office();
      const mike = await stage.us();
      const sold = async () => (await mike.call(getOurMoney, { query: {} })).states[0]?.soldCents;
      expect(await sold()).toBe(0);
      await stage.given.delivered({ account, on: "2027-04-09", lines: { [HOUSE]: 1 } });
      expect(await sold()).toBe(6200);
      // Corner Table pays the roaster, and sells the coffee on.
      const { id } = await stage.given.ownAccount({
        name: "Corner Table Cafe",
        email: "orders@cornertable.example",
        certificateFrom: "2026-08-01",
      });
      await stage.given.delivered({ account: id, on: "2027-04-09", lines: { [HOUSE]: 5 } });
      expect(await sold()).toBe(6200);
    });

    it("changes what we take in a city, for accounts that open after the shop has said yes to it", async () => {
      await stage.given.suppliers();
      const mike = await stage.us();
      const rule = { slug: "chicago", rule: "wholesaleFirstBps" } as const;
      await mike.call(setCityRule, { params: rule, body: { value: 800 } });
      const wrong = await mike.ask(setCityRule, { params: rule, body: { value: 9000 } });
      expect(wrong.details).toMatchObject({ least: 0, most: 3000 });

      const ana = await stage.team("ana");
      const page = await ana.call(listBusinessAccounts, { params: shop });
      expect(page.ratesNow).toEqual({ firstBps: 800, laterBps: 500, firstMonths: 12 });
      // Until then the shop keeps what it has said yes to.
      expect(page.offer?.rates).toEqual({ firstBps: 1000, laterBps: 500, firstMonths: 12 });
    });
  });

  describe("is forgotten", () => {
    it("after two years if it never got a bag, and seven years after its last invoice if nobody is left", async () => {
      const account = await office();
      await stage.given.delivered({ account, on: "2027-04-09", lines: { [HOUSE]: 1 } });
      await stage.given.company({ email: "lee@example.com", name: "Nobody Drinks Here" });
      const { id } = await stage.given.ownAccount({
        name: "Corner Table Cafe",
        email: "orders@cornertable.example",
      });
      await stage.given.delivered({ account: id, on: "2027-04-09", lines: { [HOUSE]: 5 } });
      await stage.world.run(
        sql`update wholesale_bill set status = 'paid', issued_on = coalesce(issued_on, '2027-04-15'), paid_with = 'outside', paid_at = '2027-04-15T15:00:00Z'`,
      );
      await stage.world.run(sql`
        update company set certificate_key = 'private/crt.pdf', certificate_sent_at = '2027-04-15T15:00:00Z'
        where slug = 'corner-table-cafe'`);
      const names = async () =>
        (await rows(sql<{ name: string }>`select name from company order by name`)).map((c) => c.name);
      await at("2029-04-10T10:00:00Z");
      expect(await names()).toEqual(["Corner Table Cafe", "Fullerton Studio", "Nobody Drinks Here"]);
      await at("2029-04-20T10:00:00Z");
      expect(await names()).toEqual(["Corner Table Cafe", "Fullerton Studio"]);
      await at("2034-04-20T10:00:00Z");
      // Sam still orders for the studio.
      expect(await names()).toEqual(["Fullerton Studio"]);
      const gone = await rows(sql<{ n: number }>`
        select count(*)::int as n from outbox where kind = 'remove_files' and payload ->> 'about' like '%private/crt.pdf%'`);
      expect(gone).toEqual([{ n: 1 }]);
      const kept = await rows(sql<{ n: number }>`select count(*)::int as n from wholesale_order`);
      expect(kept).toEqual([{ n: 1 }]);
    });
  });
});
