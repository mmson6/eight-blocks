import {
  acceptCompanyInvite,
  addBusinessAccount,
  addWholesaleCoffee,
  answerBusinessAccount,
  answerWholesaleOrder,
  askForEvent,
  askForSample,
  beginBusinessRegular,
  callOffWholesaleOrder,
  cancelBusinessOrder,
  changeBusinessAccount,
  changeBusinessOrder,
  changeBusinessRegular,
  changeCompany,
  closeBusinessAccount,
  getBusinessAccount,
  getBusinessBill,
  getBusinessOrder,
  getCompany,
  getOrderSheet,
  getPlace,
  getRoast,
  getWholesaleBill,
  getWholesaleOrder,
  getWholesalePrices,
  getWholesaleWeek,
  inviteColleague,
  listBusinessAccounts,
  listBusinessBills,
  listBusinessRegulars,
  listCompanies,
  listSuppliers,
  listWholesaleBills,
  lookAtCompanyInvite,
  lookAtStart,
  openCompany,
  pathOf,
  pauseShop,
  payBusinessBill,
  placeBusinessOrder,
  priceSheet,
  removeColleague,
  removeOtherDay,
  saidBillSent,
  savePlace,
  saveWholesaleOffer,
  saveWholesalePrices,
  sendCertificate,
  setBusinessRegular,
  setExtra,
  setOtherDay,
  setWholesaleBill,
  suggestForEvent,
  takeOffWholesale,
  typeWholesaleOrder,
  wholesaleNotOut,
  wholesaleWentOut,
} from "@eightblocks/contracts";
import { sql } from "kysely";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { adminUrl, type Browser, type StageForTest, startStage } from "./harness";

// Businesses that buy 5 lb bags (docs/WHOLESALE.md; Web 13.4 to 13.14), over HTTP and on a real database. Today is Thursday,
// April 15, 2027, 9:12 am. Blue Door roasts Guji, Marcala and its decaf on Tuesdays, the house coffee and Brazil on Thursdays, and
// orders close the day before at 6:00 pm. Cedar & Sons roasts on Fridays, and orders close today at 6:00 pm.

const SAM = "sam@fullertonstudio.example";
const ANA = "ana@bluedoorroasters.example";
const HOUSE = "House Espresso";
const BRAZIL = "Brazil Cerrado";
const MARCALA = "Honduras Marcala";
const shop = { shop: "blue-door" };
const studio = { company: "fullerton-studio" };
const FULLERTON = {
  street: "2333 W Fullerton Ave",
  unit: null,
  city: "Chicago",
  region: "IL",
  postalCode: "60647",
};
const RATES = { firstBps: 1000, laterBps: 500, firstMonths: 12 };
/** Orders for the roast of Thursday, April 22 close. In UTC, a minute later. */
const CLOSED = "2027-04-21T23:01:00Z";
/** The morning after it. */
const FRIDAY = "2027-04-23T16:00:00Z";

describe.skipIf(!adminUrl)("businesses that buy coffee", () => {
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
  const row = (coffee: string, of = "blue-door") => stage.given.row({ shop: of, coffee });
  const mail = async (to: string, template: string) => {
    const found = (await stage.given.mails({ to })).find((m) => m.template === template);
    if (!found) throw new Error(`No ${template} to ${to}`);
    return found;
  };
  /** An office that Blue Door has said yes to, and somebody who orders for it. */
  const office = async (shops: string[] = ["blue-door"]) => {
    await stage.given.suppliers();
    await stage.given.company({ email: SAM, name: "Fullerton Studio", at: shops });
    return signIn(SAM);
  };
  const lines = async (wanted: Record<string, number>, of?: string) =>
    Promise.all(
      Object.entries(wanted).map(async ([coffee, bags]) => ({ rowId: await row(coffee, of), bags })),
    );
  /** Looks at the total like the page does, and presses the button with it. */
  const order = async (b: Browser, wanted: Record<string, number>, more: object = {}) => {
    const all = await lines(wanted);
    const { totalCents } = await b.call(priceSheet, { params: studio, body: { lines: all } });
    return b.call(placeBusinessOrder, { params: studio, body: { lines: all, totalCents, ...more } });
  };
  const look = (b: Browser, number: string) => b.call(getBusinessOrder, { params: { ...studio, number } });
  const out = (b: Browser, numbers: string[], tracking: string | null = null) =>
    b.ask(wholesaleWentOut, { params: shop, body: { numbers, tracking } });
  /** What stands on each account of our books, without zeros. */
  const ledger = async (kinds: string[]) => {
    const rows = await stage.world.db
      .selectFrom("posting as p")
      .innerJoin("journal_entry as j", "j.id", "p.journal_entry_id")
      .innerJoin("account as a", "a.id", "p.account_id")
      .select((e) => ["a.code", e.fn.sum<number>("p.amount_cents").as("cents")])
      .where("j.kind", "in", kinds)
      .groupBy("a.code")
      .execute();
    return Object.fromEntries(rows.map((r) => [r.code, Number(r.cents)]).filter(([, c]) => c !== 0));
  };

  describe("opening an account", () => {
    it("suggests how much coffee twelve people drink, and says where it is and what it costs", async () => {
      await stage.given.suppliers();
      const start = await stage.browser().call(lookAtStart, {
        query: { market: "chicago", people: 12, zip: "60647" },
      });
      // North Branch only lets people fetch it, and that counts, too.
      expect(start).toEqual({
        bags: 1,
        everyWeeks: 2,
        cups: 120,
        fromCents: 5800,
        roasters: 3,
        resale: { region: "IL", form: "Form CRT-61" },
      });
    });

    it("opens for somebody who is signed in, and nobody else sees it", async () => {
      await stage.given.suppliers();
      const { browser, email } = await stage.customer("Sam Ortiz");
      const { slug } = await browser.call(openCompany, {
        body: {
          market: "chicago",
          name: "Fullerton Studio",
          kind: "office",
          drinkers: 12,
          sellsItOn: false,
          address: FULLERTON,
          overruled: true,
          email,
        },
      });
      expect(slug).toBe("fullerton-studio");
      const page = await browser.call(getCompany, { params: { company: slug } });
      expect(page.details).toMatchObject({ name: "Fullerton Studio", drinkers: 12, grind: "whole_bean" });
      expect(page.people).toEqual([{ id: expect.any(String), email, name: "Sam Ortiz", isYou: true }]);
      expect((await browser.call(listCompanies, {})).companies).toEqual([{ slug, name: "Fullerton Studio" }]);

      const stranger = (await stage.customer("Leo")).browser;
      expect((await stranger.ask(getCompany, { params: { company: slug } })).status).toBe(404);
      expect((await stage.browser().ask(getCompany, { params: { company: slug } })).status).toBe(401);
      // The next one of this name gets another address.
      const again = await stage.given.company({ email: "x@example.com", name: "Fullerton Studio" });
      expect(again.slug).toBe("fullerton-studio-2");
    });

    it("lets a colleague in through the link in the email, once", async () => {
      const sam = await office();
      await sam.call(inviteColleague, { params: studio, body: { email: "Kai@Fullertonstudio.example" } });
      const letter = await mail("kai@fullertonstudio.example", "business_invite");
      const token = /\/business\/join\/([^\s"<)]+)/.exec(letter.text)?.[1] ?? "";
      const kai = await signIn("kai@fullertonstudio.example");
      expect(await stage.browser().call(lookAtCompanyInvite, { params: { token } })).toMatchObject({
        company: "Fullerton Studio",
        shop: null,
        state: { is: "open" },
      });
      expect(await kai.call(acceptCompanyInvite, { params: { token }, body: {} })).toEqual({
        slug: "fullerton-studio",
      });
      // Whoever is in already gets in again. Nobody else does.
      await kai.call(acceptCompanyInvite, { params: { token }, body: {} });
      const leo = (await stage.customer("Leo")).browser;
      expect((await leo.ask(acceptCompanyInvite, { params: { token }, body: {} })).code).toBe("code_ended");

      const { people } = await sam.call(getCompany, { params: studio });
      const kaiIs = people.find((p) => !p.isYou);
      await sam.call(removeColleague, {
        params: { ...studio, id: kaiIs?.id ?? "" },
        query: { what: "person" },
      });
      expect((await kai.ask(getCompany, { params: studio })).status).toBe(404);
      const me = people.find((p) => p.isYou);
      const last = await sam.ask(removeColleague, {
        params: { ...studio, id: me?.id ?? "" },
        query: { what: "person" },
      });
      expect([last.code, last.details.why]).toEqual(["not_yours", "last_one"]);
    });
    it("becomes one business when two roasters have typed in the same café", async () => {
      const EMAIL = "orders@cornertable.example";
      await stage.given.suppliers();
      const typed = (at: string) =>
        stage.given.ownAccount({
          shop: at,
          name: "Corner Table Cafe",
          email: EMAIL,
          pays: "here",
          certificateFrom: "2026-08-01",
        });
      const [ours, theirs] = [await typed("blue-door"), await typed("cedar-and-sons")];
      const on = "2027-04-09";
      await stage.given.delivered({ account: ours.id, on, lines: { [HOUSE]: 1 } });
      const cedar = { account: theirs.id, shop: "cedar-and-sons", on, lines: { "Peru San Ignacio": 1 } };
      await stage.given.delivered(cedar);
      const tokens = (await stage.given.mails({ to: EMAIL }))
        .filter((m) => m.template === "business_invite")
        .map((m) => /\/business\/join\/([^\s"<)]+)/.exec(m.text)?.[1] ?? "");
      const cafe = await signIn(EMAIL);
      const [last = "", first = ""] = tokens;
      const { slug } = await cafe.call(acceptCompanyInvite, { params: { token: first }, body: {} });
      // Nobody can put it into a business that is not theirs.
      const wrong = await cafe.ask(acceptCompanyInvite, {
        params: { token: last },
        body: { into: "nobody" },
      });
      expect(wrong.status).toBe(404);
      const params = { token: last };
      expect(await cafe.call(acceptCompanyInvite, { params, body: { into: slug } })).toEqual({ slug });

      expect((await cafe.call(listCompanies, {})).companies).toEqual([{ slug, name: "Corner Table Cafe" }]);
      const page = await cafe.call(getCompany, { params: { company: slug } });
      expect(page.accounts.map((a) => [a.shop.slug, a.state.is])).toEqual([
        ["blue-door", "open"],
        ["cedar-and-sons", "open"],
      ]);
      // One invoice for both of them, as for everybody.
      const { bills } = await cafe.call(listBusinessBills, { params: { company: slug } });
      expect(bills).toMatchObject([
        { month: "2027-04", totalCents: 12_300, shops: ["Blue Door Roasters", "Cedar & Sons Coffee"] },
      ]);
      const theo = await stage.team("theo");
      const { accounts } = await theo.call(listBusinessAccounts, { params: { shop: "cedar-and-sons" } });
      expect(accounts).toMatchObject([{ id: theirs.id, name: "Corner Table Cafe", owesCents: 6100 }]);
      // The link still leads whoever is in to the one that is left.
      expect(await cafe.call(acceptCompanyInvite, { params, body: {} })).toEqual({ slug });
    });
  });

  describe("ordering", () => {
    it("puts bags of several roasters into one order, with the sales tax of an office", async () => {
      const sam = await office(["blue-door", "cedar-and-sons"]);
      const wanted = [
        ...(await lines({ [HOUSE]: 1 })),
        ...(await lines({ "Peru San Ignacio": 1 }, "cedar-and-sons")),
      ];
      const priced = await sam.call(priceSheet, { params: studio, body: { lines: wanted } });
      expect(priced).toMatchObject({ taxCents: 185, totalCents: 12_485 });
      expect(priced.orders.map((o) => [o.shop.name, o.way, o.roastOn, o.goesOutOn, o.asks])).toEqual([
        ["Blue Door Roasters", "delivery", "2027-04-22", "2027-04-23", false],
        ["Cedar & Sons Coffee", "shipping", "2027-04-16", "2027-04-16", false],
      ]);

      const wrong = await sam.ask(placeBusinessOrder, {
        params: studio,
        body: { lines: wanted, totalCents: 12_000 },
      });
      expect([wrong.code, wrong.details.totalCents]).toEqual(["total_changed", 12_485]);

      const { orders } = await sam.call(placeBusinessOrder, {
        params: studio,
        body: { lines: wanted, totalCents: 12_485 },
      });
      expect(orders).toHaveLength(2);
      const sheet = await sam.call(getOrderSheet, { params: studio });
      expect(sheet.running.map((o) => [o.shop.name, o.state.is]).sort()).toEqual([
        ["Blue Door Roasters", "goes_out"],
        ["Cedar & Sons Coffee", "goes_out"],
      ]);
      expect(sheet.coffees.filter((c) => c.usual).map((c) => c.name)).toEqual([HOUSE, "Peru San Ignacio"]);
      expect(sheet.last.map((l) => l.bags)).toEqual([1, 1]);
      const letter = await mail(SAM, "business_ordered");
      expect(letter.text).toContain("$124.85");
      expect(letter.text).toContain("Blue Door delivers Fri, Apr 23");
    });

    it("can be changed and taken back until orders for the roast close", async () => {
      const sam = await office();
      const { orders } = await order(sam, { [HOUSE]: 1 });
      const number = orders[0]?.number ?? "";
      // The roaster raises the price meanwhile. What is in the order keeps the one that its page says.
      await sql`update wholesale_coffee set price_cents = 7200 where id = ${await row(HOUSE)}`.execute(
        stage.world.db,
      );
      await sam.call(changeBusinessOrder, {
        params: { ...studio, number },
        body: { lines: await lines({ [HOUSE]: 2, [BRAZIL]: 1 }) },
      });
      expect(await look(sam, number)).toMatchObject({ coffeeCents: 18_200, taxCents: 273, mayChange: true });

      await at(CLOSED);
      const late = await sam.ask(changeBusinessOrder, {
        params: { ...studio, number },
        body: { lines: await lines({ [HOUSE]: 1 }) },
      });
      expect(late.code).toBe("too_late");
      expect((await sam.ask(cancelBusinessOrder, { params: { ...studio, number } })).code).toBe("too_late");
      expect(await look(sam, number)).toMatchObject({ mayChange: false, mayCancel: false });

      const next = (await order(sam, { [HOUSE]: 1 })).orders[0]?.number ?? "";
      expect((await look(sam, next)).roastOn).toBe("2027-04-29");
      await sam.call(cancelBusinessOrder, { params: { ...studio, number: next } });
      expect(await look(sam, next)).toMatchObject({
        state: { is: "called_off", by: "company" },
        mayCancel: false,
      });
    });

    it("makes two orders when no roast has both coffees", async () => {
      const sam = await office();
      const { orders } = await sam.call(priceSheet, {
        params: studio,
        body: { lines: await lines({ [HOUSE]: 1, "Ethiopia Guji Hambela": 1 }) },
      });
      expect(orders.map((o) => o.roastOn).sort()).toEqual(["2027-04-20", "2027-04-22"]);
    });

    it("asks a roaster that does not know them yet, and goes into a roast with its yes", async () => {
      const sam = await office([]);
      const { orders } = await order(sam, { [HOUSE]: 1 }, { words: "We are twelve people." });
      const number = orders[0]?.number ?? "";
      expect(orders).toEqual([{ number, asks: true }]);
      const asked = await mail(ANA, "wholesale_asked");
      expect(asked.subject).toBe("Fullerton Studio wants to order from you");
      expect(asked.text).toContain("We are twelve people.");

      const ana = await stage.team("ana");
      const { accounts, asks } = await ana.call(listBusinessAccounts, { params: shop });
      expect(accounts).toMatchObject([
        { name: "Fullerton Studio", state: { is: "asked" }, broughtBy: "eightblocks" },
      ]);
      expect(asks.map((o) => o.number)).toEqual([number]);
      const id = accounts[0]?.id ?? "";
      // Who found it here pays here: our part comes with the payment.
      const outside = await ana.ask(answerBusinessAccount, {
        params: { ...shop, id },
        body: { say: "yes", pays: "delivery", payDays: 30 },
      });
      expect(outside.code).toBe("invalid_request");
      await ana.call(answerBusinessAccount, { params: { ...shop, id }, body: { say: "yes", pays: "here" } });
      expect(await look(sam, number)).toMatchObject({ state: { is: "goes_out" }, roastOn: "2027-04-22" });
      expect((await mail(SAM, "business_account")).subject).toBe("Your account at Blue Door is open");

      const account = await ana.call(getBusinessAccount, { params: { ...shop, id } });
      expect(account.rate).toEqual({ nowBps: 1000, later: { from: "2028-04-15", bps: 500 } });
    });

    it("sells out before the yes: the account opens all the same, and the order says why it ended", async () => {
      const sam = await office([]);
      const number = (await order(sam, { [HOUSE]: 1 })).orders[0]?.number ?? "";
      await sql`update product set sale_state = 'sold_out' where slug = 'house-espresso'`.execute(
        stage.world.db,
      );
      const ana = await stage.team("ana");
      const id = (await ana.call(listBusinessAccounts, { params: shop })).accounts[0]?.id ?? "";
      await ana.call(answerBusinessAccount, { params: { ...shop, id }, body: { say: "yes", pays: "here" } });
      expect((await mail(SAM, "business_account")).subject).toBe("Your account at Blue Door is open");
      expect((await look(sam, number)).state).toMatchObject({ is: "called_off", because: "sold_out" });
      expect((await mail(SAM, "business_called_off")).text).toContain("sold out");
    });

    it("hears no with a reason, and cannot ask the same roaster again", async () => {
      const sam = await office([]);
      const { orders } = await order(sam, { [HOUSE]: 1 });
      const ana = await stage.team("ana");
      const { accounts } = await ana.call(listBusinessAccounts, { params: shop });
      await ana.call(answerBusinessAccount, {
        params: { ...shop, id: accounts[0]?.id ?? "" },
        body: { say: "no", words: "We are full until June." },
      });
      expect((await mail(SAM, "business_account")).text).toContain("We are full until June.");
      expect((await look(sam, orders[0]?.number ?? "")).state).toEqual({
        is: "declined",
        because: "We are full until June.",
      });
      const { roasters } = await sam.call(listSuppliers, { params: studio });
      expect(roasters.map((r) => r.shop.slug)).not.toContain("blue-door");
    });

    it("waits for the next roast without an answer, and ends after a week", async () => {
      const sam = await office([]);
      const number = (await order(sam, { [HOUSE]: 1 })).orders[0]?.number ?? "";
      await stage.settle();
      await at(CLOSED);
      expect(await look(sam, number)).toMatchObject({ state: { is: "asked" }, roastOn: "2027-04-29" });
      expect((await stage.mailsTo(ANA)).filter((t) => t === "wholesale_asked")).toHaveLength(2);
      await at("2027-04-28T23:01:00Z");
      expect(await look(sam, number)).toMatchObject({
        state: { is: "no_answer" },
      });
      expect((await mail(SAM, "business_answer")).subject).toContain("did not answer");
    });

    it("sends one free sample from each roaster that offers it", async () => {
      const sam = await office([]);
      const { roasters } = await sam.call(listSuppliers, { params: studio });
      const cedar = roasters.find((r) => r.shop.slug === "cedar-and-sons");
      const wish = { shopId: cedar?.shop.id ?? "", rowId: await row("Peru San Ignacio", "cedar-and-sons") };
      const { number } = await sam.call(askForSample, { params: studio, body: wish });
      expect((await sam.ask(askForSample, { params: studio, body: wish })).code).toBe("too_often");

      const theo = await stage.team("theo");
      const cedarShop = { shop: "cedar-and-sons" };
      await theo.call(answerWholesaleOrder, { params: { ...cedarShop, number }, body: { yes: true } });
      const sample = await look(sam, number);
      expect(sample).toMatchObject({
        kind: "sample",
        state: { is: "goes_out" },
        coffeeCents: 0,
        taxCents: 0,
      });
      expect(sample.lines).toMatchObject([{ name: "Peru San Ignacio", bags: 1, grams: 340 }]);
      // A yes to a sample is no account, so the first real order still asks.
      const { accounts } = await theo.call(listBusinessAccounts, { params: cedarShop });
      expect(accounts[0]?.state.is).toBe("asked");
      await at("2027-04-16T20:00:00Z");
      await theo.call(wholesaleWentOut, { params: cedarShop, body: { numbers: [number] } });
      expect((await sam.call(listBusinessBills, { params: studio })).bills).toEqual([]);
    });
  });

  describe("coffee for an event", () => {
    it("is suggested for so many people, asked for in time, and becomes an order with a yes", async () => {
      const sam = await office();
      const { shopId, bags, plan } = await sam.call(suggestForEvent, {
        params: studio,
        query: { on: "2027-05-01", people: 120 },
      });
      expect(bags).toBe(2);
      // Its last roast before the day has no decaf, and the one two days before it has.
      expect(plan).toMatchObject({ roastOn: "2027-04-27", askBy: "2027-04-20", goesOutOn: "2027-04-28" });
      expect(plan?.lines.map((l) => [l.name, l.bags])).toEqual([
        [MARCALA, 1],
        ["Decaf Peru Cajamarca", 1],
      ]);
      const { number } = await sam.call(askForEvent, {
        params: studio,
        body: { on: "2027-05-01", people: 120, shopId: shopId ?? "", words: "Drip urns." },
      });
      const asked = await mail(ANA, "wholesale_asked");
      expect(asked.subject).toBe("Fullerton Studio asks for coffee for an event");

      const ana = await stage.team("ana");
      const { asks } = await ana.call(getWholesaleWeek, { params: shop, query: {} });
      expect(asks).toMatchObject([{ number, event: { on: "2027-05-01", people: 120 }, words: "Drip urns." }]);
      // One more bag of the first coffee, because it is a warm evening.
      await ana.call(answerWholesaleOrder, {
        params: { ...shop, number },
        body: {
          yes: true,
          bags: await lines({ [MARCALA]: 2, "Decaf Peru Cajamarca": 1 }),
          words: "We bring it at noon.",
        },
      });
      expect(await look(sam, number)).toMatchObject({ state: { is: "goes_out" }, coffeeCents: 19_000 });
      const yes = await mail(SAM, "business_answer");
      expect(yes.subject).toBe("Blue Door says yes to your event");
      expect(yes.text).toContain("We bring it at noon.");
      expect(yes.text).toContain("$192.85");
    });

    it("comes too late when its roast is less than a week away, and can be taken back before the yes", async () => {
      const sam = await office();
      const soon = await sam.call(suggestForEvent, {
        params: studio,
        query: { on: "2027-04-22", people: 40 },
      });
      expect(soon.plan).toMatchObject({ roastOn: "2027-04-20", isLate: true });
      const none = await sam.call(suggestForEvent, {
        params: studio,
        query: { on: "2027-04-18", people: 40 },
      });
      expect(none.plan).toBeNull();
      const late = await sam.ask(askForEvent, {
        params: studio,
        body: { on: "2027-04-22", people: 40, shopId: soon.shopId ?? "" },
      });
      expect([late.code, late.details.why]).toEqual(["too_late", "ask_by"]);

      const { number } = await sam.call(askForEvent, {
        params: studio,
        body: { on: "2027-05-08", people: 40, shopId: soon.shopId ?? "" },
      });
      await sam.call(cancelBusinessOrder, { params: { ...studio, number } });
      expect(await stage.mailsTo(ANA)).toContain("wholesale_not_any_more");
    });
  });

  describe("regular orders", () => {
    const begin = async (b: Browser, more: object = {}) => {
      const { roasters } = await b.call(listBusinessRegulars, { params: studio });
      return b.call(beginBusinessRegular, {
        params: studio,
        body: {
          shopId: roasters[0]?.shop.id ?? "",
          lines: await lines({ [HOUSE]: 1 }),
          everyWeeks: 2,
          firstOn: "2027-04-22",
          ...more,
        },
      });
    };
    const mine = async (b: Browser) => (await b.call(listBusinessRegulars, { params: studio })).regular[0];
    /** The number of the order that comes next. */
    const nextOf = async (b: Browser): Promise<string> => {
      const state = (await mine(b))?.state;
      return state?.is === "next_is_planned" ? state.number : "";
    };

    it("stand in the roast plan at once, and a day before orders close the company hears it", async () => {
      const sam = await office();
      await begin(sam);
      expect(await mine(sam)).toMatchObject({
        everyWeeks: 2,
        weekday: 4,
        lines: [{ name: HOUSE, bags: 1 }],
        state: { is: "next_is_planned", roastOn: "2027-04-22", goesOutOn: "2027-04-23" },
      });
      await at("2027-04-20T14:00:00Z");
      const soon = await mail(SAM, "business_soon");
      expect(soon.text).toContain("$62.93");
      expect(soon.text).toContain("until Wed, Apr 21, 6:00 pm");
      const ana = await stage.team("ana");
      const { orders } = await ana.call(getWholesaleWeek, { params: shop, query: {} });
      expect(orders.map((o) => [o.company.name, o.kind, o.roastOn])).toEqual([
        ["Fullerton Studio", "regular", "2027-04-22"],
      ]);
      // After it has left, the next one is there by itself.
      await at(FRIDAY);
      expect((await out(ana, [orders[0]?.number ?? ""])).status).toBe(200);
      expect((await mine(sam))?.state).toMatchObject({ is: "next_is_planned", roastOn: "2027-05-06" });
    });

    it("can be skipped, changed, paused and stopped until orders close", async () => {
      const sam = await office();
      const { id } = await begin(sam);
      const first = await nextOf(sam);
      await sam.call(cancelBusinessOrder, { params: { ...studio, number: first } });
      expect((await mine(sam))?.state).toMatchObject({ roastOn: "2027-05-06" });

      const one = { params: { ...studio, id } };
      await sam.call(changeBusinessRegular, {
        ...one,
        body: { lines: await lines({ [HOUSE]: 2, [BRAZIL]: 1 }), everyWeeks: 1, firstOn: "2027-04-27" },
      });
      expect(await look(sam, await nextOf(sam))).toMatchObject({
        roastOn: "2027-04-29",
        coffeeCents: 18_200,
      });

      await sam.call(setBusinessRegular, { ...one, body: { to: "pause", until: "2027-05-10" } });
      expect(await mine(sam)).toMatchObject({ state: { is: "paused", until: "2027-05-10" } });
      await at("2027-05-06T15:00:00Z");
      expect(await mine(sam)).toMatchObject({ state: { is: "next_is_planned", roastOn: "2027-05-13" } });

      await sam.call(setBusinessRegular, { ...one, body: { to: "stop" } });
      expect(await mine(sam)).toBeUndefined();
      const { running } = await sam.call(getOrderSheet, { params: studio });
      expect(running).toEqual([]);
    });

    it("goes on when nobody pressed “It went out”, and the shop is asked once", async () => {
      const sam = await office();
      await begin(sam);
      const first = await nextOf(sam);
      // It was due on Friday. That evening nobody is asked yet.
      await at("2027-04-24T14:30:00Z");
      expect(await stage.mailsTo(ANA)).not.toContain("wholesale_forgotten");
      expect(await nextOf(sam)).toBe(first);
      await at("2027-04-24T15:05:00Z");
      const asked = await mail(ANA, "wholesale_forgotten");
      expect(asked.subject).toBe("Did the coffee for Fullerton Studio go out?");
      expect(asked.text).toContain("5 lb House Espresso. Fri, Apr 23");
      expect(asked.text).toContain("Until somebody does, it stands on no invoice");
      await stage.given.clock({ minutes: 11 });
      expect((await mine(sam))?.state).toMatchObject({ is: "next_is_planned", roastOn: "2027-05-06" });

      // Days later somebody presses it after all. It stands on the invoice, and nothing is planned twice.
      await at("2027-04-28T15:00:00Z");
      const ana = await stage.team("ana");
      const next = await nextOf(sam);
      expect((await out(ana, [first])).status).toBe(200);
      // The wrong line, and back. The turn that waits had been planned before.
      await ana.call(wholesaleNotOut, { params: { ...shop, number: first } });
      expect(await nextOf(sam)).toBe(next);
      expect((await out(ana, [first])).status).toBe(200);
      await stage.given.clock({ minutes: 11 });
      expect(await look(sam, first)).toMatchObject({ state: { is: "went_out" } });
      expect((await mine(sam))?.state).toMatchObject({ is: "next_is_planned", roastOn: "2027-05-06" });
      expect((await stage.mailsTo(ANA)).filter((t) => t === "wholesale_forgotten")).toHaveLength(1);
    });

    it("leaves out a turn that falls into a break of the roaster, and says so in time", async () => {
      const sam = await office();
      await begin(sam);
      const first = await nextOf(sam);
      const ana = await stage.team("ana");
      await at(FRIDAY);
      await ana.call(pauseShop, { params: shop, body: { until: "2027-05-10", note: null } });
      // What was ordered before still goes out. Its next turn, on May 6, falls into the break.
      expect((await out(ana, [first])).status).toBe(200);
      expect((await mine(sam))?.state).toEqual({ is: "looks_for_a_roast" });
      await at("2027-05-03T14:00:00Z");
      expect(await stage.mailsTo(SAM)).not.toContain("business_skipped");
      await at("2027-05-04T14:00:00Z");
      const left = await mail(SAM, "business_skipped");
      expect(left.subject).toBe("No coffee from Blue Door around Thu, May 6");
      expect(left.text).toContain("Blue Door takes no orders at the moment");
      await at("2027-05-10T14:00:00Z");
      await stage.given.clock({ minutes: 11 });
      expect((await mine(sam))?.state).toMatchObject({ is: "next_is_planned", roastOn: "2027-05-20" });
      expect((await stage.mailsTo(SAM)).filter((t) => t === "business_skipped")).toHaveLength(1);
    });

    it("needs a roaster that has said yes, and coffees of one roast", async () => {
      const sam = await office([]);
      expect((await sam.call(listBusinessRegulars, { params: studio })).roasters).toEqual([]);
      const cedar = (await sam.call(listSuppliers, { params: studio })).roasters.find(
        (r) => r.shop.slug === "cedar-and-sons",
      );
      const no = await sam.ask(beginBusinessRegular, {
        params: studio,
        body: {
          shopId: cedar?.shop.id ?? "",
          lines: await lines({ "Peru San Ignacio": 1 }, "cedar-and-sons"),
          everyWeeks: 1,
          firstOn: "2027-04-23",
        },
      });
      expect([no.code, no.details.why]).toEqual(["not_yours", "no_account"]);
    });
  });

  describe("what the roaster does", () => {
    const start = async () => {
      const ana = await stage.team("ana");
      const { offer, ratesNow } = await ana.call(listBusinessAccounts, { params: shop });
      expect([offer, ratesNow]).toEqual([null, RATES]);
      return ana;
    };
    const offer = {
      takesNew: true,
      deliversMiles: 3,
      ships: false,
      pickup: true,
      samples: false,
      howToPay: "Check to Blue Door Roasters LLC.",
    };

    it("begins with a yes to what we take, and staff cannot give it", async () => {
      const ana = await start();
      const without = await ana.ask(saveWholesaleOffer, { params: shop, body: offer });
      expect([without.code, without.details.why]).toEqual(["changed_meanwhile", "rates"]);
      const jamie = await stage.team("jamie");
      const no = await jamie.ask(saveWholesaleOffer, { params: shop, body: { ...offer, agreesTo: RATES } });
      expect(no.status).toBe(403);
      const nowhere = { ...offer, deliversMiles: null, pickup: false, agreesTo: RATES };
      expect((await ana.ask(saveWholesaleOffer, { params: shop, body: nowhere })).code).toBe(
        "invalid_request",
      );
      await ana.call(saveWholesaleOffer, { params: shop, body: { ...offer, agreesTo: RATES } });
      expect((await ana.call(listBusinessAccounts, { params: shop })).offer).toMatchObject({ rates: RATES });
    });

    it("cannot take away the only way to somebody who has an account", async () => {
      await stage.given.suppliers();
      await stage.given.company({ email: SAM, name: "Fullerton Studio", zip: "60614", at: ["blue-door"] });
      const ana = await stage.team("ana");
      const one = { ...offer, deliversMiles: 1, pickup: false, agreesTo: null };
      const no = await ana.ask(saveWholesaleOffer, { params: shop, body: one });
      expect([no.code, no.details]).toEqual([
        "invalid_request",
        { field: "ways", why: "somebody", who: "Fullerton Studio" },
      ]);
      await ana.call(saveWholesaleOffer, { params: shop, body: { ...one, pickup: true } });
    });

    it("keeps a price list, prices of one account, and a blend that nobody else sees", async () => {
      const ana = await start();
      await ana.call(saveWholesaleOffer, { params: shop, body: { ...offer, agreesTo: RATES } });
      const { more } = await ana.call(getWholesalePrices, { params: shop });
      const house = more.find((x) => x.name === HOUSE)?.id ?? "";
      const { id: rowId } = await ana.call(addWholesaleCoffee, {
        params: shop,
        body: { what: "coffee", coffeeId: house, priceCents: 6200 },
      });
      const { id } = await ana.call(addBusinessAccount, {
        params: shop,
        body: {
          name: "Corner Table Cafe",
          kind: "cafe",
          drinkers: null,
          sellsItOn: true,
          address: FULLERTON,
          email: "orders@cornertable.example",
          pays: "delivery",
          payDays: 30,
          certificateFrom: "2026-08-01",
        },
      });
      await ana.call(addWholesaleCoffee, {
        params: shop,
        body: { what: "blend", name: "Corner Table Blend", accountId: id, priceCents: 6000 },
      });
      await ana.call(saveWholesalePrices, {
        params: shop,
        body: { prices: [{ rowId, accountId: id, priceCents: 5900 }] },
      });
      const page = await ana.call(getBusinessAccount, { params: { ...shop, id } });
      expect(page.list.map((c) => [c.name, c.priceCents, c.isTheirs])).toEqual([
        [HOUSE, 5900, false],
        ["Corner Table Blend", 6000, true],
      ]);
      expect(page).toMatchObject({ broughtBy: "roastery", rate: { nowBps: 0, later: null } });
      expect(page.certificate).toMatchObject({ state: { is: "counts", until: "2029-08-01" } });

      // Somebody else reads the list price, and no blend.
      await stage.given.company({ email: SAM, name: "Fullerton Studio", at: ["blue-door"] });
      const sheet = await (await signIn(SAM)).call(getOrderSheet, { params: studio });
      expect(sheet.coffees.map((c) => [c.name, c.priceCents])).toEqual([[HOUSE, 6200]]);
    });

    it("types an order that came as a text, and the café gets an invitation with its first email", async () => {
      await stage.given.suppliers();
      const { id } = await stage.given.ownAccount({
        name: "Corner Table Cafe",
        email: "orders@cornertable.example",
        certificateFrom: "2026-08-01",
      });
      const jamie = await stage.team("jamie");
      const { numbers } = await jamie.call(typeWholesaleOrder, {
        params: { ...shop, id },
        body: { lines: await lines({ [HOUSE]: 5, [BRAZIL]: 2 }) },
      });
      const seen = await jamie.call(getWholesaleOrder, { params: { ...shop, number: numbers[0] ?? "" } });
      expect(seen).toMatchObject({ typed: true, coffeeCents: 42_600, taxCents: 0, state: { roast: "open" } });
      const letter = await mail("orders@cornertable.example", "business_ordered");
      expect(letter.text).toContain("Blue Door has written it down.");
      expect(letter.text).toContain("/business/join/");

      const invited = await mail("orders@cornertable.example", "business_invite");
      const token = /\/business\/join\/([^\s"<)]+)/.exec(invited.text)?.[1] ?? "";
      const cafe = await signIn("orders@cornertable.example");
      const { slug } = await cafe.call(acceptCompanyInvite, { params: { token }, body: {} });
      expect((await cafe.call(getOrderSheet, { params: { company: slug } })).running).toHaveLength(1);
    });

    it("cannot send out what is not roasted, takes a tap back, and bills nothing twice", async () => {
      const sam = await office();
      const number = (await order(sam, { [HOUSE]: 1 })).orders[0]?.number ?? "";
      const jamie = await stage.team("jamie");
      const early = await out(jamie, [number]);
      expect([early.code, early.details.why]).toEqual(["too_late", "not_roasted"]);

      await at(FRIDAY);
      expect((await out(jamie, [number])).status).toBe(200);
      expect((await out(jamie, [number])).status).toBe(200);
      expect((await sam.call(listBusinessBills, { params: studio })).bills).toMatchObject([
        { month: "2027-04", state: { is: "grows" }, totalCents: 6293, payHere: true, dueOn: "2027-05-01" },
      ]);
      await jamie.call(wholesaleNotOut, { params: { ...shop, number } });
      expect((await sam.call(listBusinessBills, { params: studio })).bills).toEqual([]);
      expect(await stage.mailsTo(SAM)).not.toContain("business_out");

      await out(jamie, [number], "9400111899223345");
      await stage.given.clock({ minutes: 11 });
      expect((await mail(SAM, "business_out")).text).toContain("9400111899223345");
      expect((await jamie.ask(wholesaleNotOut, { params: { ...shop, number } })).code).toBe("too_late");
    });

    it("can call an order off with a reason, and close an account", async () => {
      const sam = await office();
      const number = (await order(sam, { [HOUSE]: 1 })).orders[0]?.number ?? "";
      const ana = await stage.team("ana");
      await ana.call(callOffWholesaleOrder, {
        params: { ...shop, number },
        body: { words: "Our grinder is broken." },
      });
      expect((await mail(SAM, "business_called_off")).text).toContain("Our grinder is broken.");

      const { accounts } = await ana.call(listBusinessAccounts, { params: shop });
      const id = accounts[0]?.id ?? "";
      // Its first year here was over long ago.
      await sql`update wholesale_account set first_until = '2026-09-01' where id = ${id}`.execute(
        stage.world.db,
      );
      const rate = async () => (await ana.call(getBusinessAccount, { params: { ...shop, id } })).rate?.nowBps;
      expect(await rate()).toBe(RATES.laterBps);
      await ana.call(closeBusinessAccount, { params: { ...shop, id }, body: { to: "closed" } });
      const { roasters } = await sam.call(listSuppliers, { params: studio });
      expect(roasters.map((r) => r.shop.slug)).not.toContain("blue-door");
      await ana.call(closeBusinessAccount, { params: { ...shop, id }, body: { to: "open" } });
      expect((await sam.call(listSuppliers, { params: studio })).roasters[0]?.state?.is).toBe("open");
      expect(await rate()).toBe(RATES.laterBps);
    });

    it("sees nothing of another roaster's businesses", async () => {
      await office();
      const theo = await stage.team("theo");
      const id = await stage.given.accountOf({ company: "fullerton-studio" });
      expect((await theo.ask(getBusinessAccount, { params: { shop: "cedar-and-sons", id } })).status).toBe(
        404,
      );
      expect((await theo.ask(listBusinessAccounts, { params: shop })).status).toBe(404);
    });
  });

  describe("a roast that is not there anymore", () => {
    it("takes its orders along when it moves, and into the next roast when it is called off", async () => {
      const sam = await office();
      const number = (await order(sam, { [HOUSE]: 1 })).orders[0]?.number ?? "";
      await stage.world.run(sql`
        update roast r set status = 'cancelled', off_because = 'called_off' from roastery s
        where s.id = r.roastery_id and s.slug = 'blue-door' and r.roast_on = '2027-04-22'`);
      await stage.given.clock({ minutes: 11 });
      expect(await look(sam, number)).toMatchObject({ roastOn: "2027-04-29", goesOutOn: "2027-04-30" });
      const moved = await mail(SAM, "business_moved");
      expect(moved.subject).toBe("Your coffee from Blue Door comes Fri, Apr 30");
      expect(moved.text).toContain("planned for Fri, Apr 23");
    });

    it("a closed door: whoever fetches it comes on the next open day, and on the first one if it opens after all", async () => {
      await stage.given.suppliers();
      const ana = await stage.team("ana");
      const fetched = { deliversMiles: null, ships: false, pickup: true, takesNew: true, samples: true };
      await ana.call(saveWholesaleOffer, {
        params: shop,
        body: { ...fetched, howToPay: "A check to Blue Door Roasters LLC.", agreesTo: null },
      });
      await stage.given.company({ email: SAM, name: "Fullerton Studio", at: ["blue-door"] });
      const sam = await signIn(SAM);
      const number = (await order(sam, { [HOUSE]: 1 })).orders[0]?.number ?? "";
      expect(await look(sam, number)).toMatchObject({ getsThere: "pickup", goesOutOn: "2027-04-23" });

      const friday = { params: { ...shop, day: "2027-04-23" } };
      await ana.call(setOtherDay, {
        ...friday,
        body: { isClosed: true, opens: null, closes: null, note: "The power is out." },
      });
      await stage.given.clock({ minutes: 11 });
      expect(await look(sam, number)).toMatchObject({ roastOn: "2027-04-22", goesOutOn: "2027-04-24" });
      const later = await mail(SAM, "business_moved");
      expect(later.subject).toBe("Your coffee from Blue Door is ready Sat, Apr 24");
      expect(later.text).toContain("Blue Door is closed on the day on which you wanted to come.");
      expect(later.text).toContain("planned for Fri, Apr 23");

      await ana.call(removeOtherDay, friday);
      await stage.given.clock({ minutes: 11 });
      expect(await look(sam, number)).toMatchObject({ goesOutOn: "2027-04-23" });
      expect((await mail(SAM, "business_moved")).text).toContain(
        "Blue Door is open on Fri, Apr 23 after all.",
      );
    });

    it("hears nothing when the roaster only changes the opening hours, and what the shop typed for itself stays", async () => {
      const sam = await office();
      const number = (await order(sam, { [HOUSE]: 1 })).orders[0]?.number ?? "";
      const ana = await stage.team("ana");
      const roast = () => ana.call(getRoast, { params: { ...shop, on: "2027-04-22" } });
      const before = await roast();
      const house = before.coffees.find((c) => c.name === "House Espresso");
      await ana.call(setExtra, {
        params: { ...shop, id: before.id },
        body: { product: house?.id ?? "", website: 2268 },
      });
      const place = await ana.call(getPlace, { params: shop });
      await ana.call(savePlace, {
        params: shop,
        body: { hours: place.hours, note: "Ring the bell.", freeFromCents: null },
      });
      await stage.given.clock({ minutes: 11 });
      expect(await look(sam, number)).toMatchObject({ roastOn: "2027-04-22", goesOutOn: "2027-04-23" });
      expect(await stage.mailsTo(SAM)).not.toContain("business_moved");
      const after = await roast();
      expect(after.id).toBe(before.id);
      expect(after.coffees.find((c) => c.name === "House Espresso")?.extra).toMatchObject({ website: 2268 });
      expect(after.businessGrams).toBe(2268);
    });
  });

  describe("paying", () => {
    /** One bag of the house coffee went out this month. */
    const billed = async () => {
      const sam = await office(["blue-door", "cedar-and-sons"]);
      const account = await stage.given.accountOf({ company: "fullerton-studio" });
      await stage.given.delivered({ account, on: "2027-04-09", lines: { [HOUSE]: 1 } });
      const other = await stage.given.accountOf({ company: "fullerton-studio", shop: "cedar-and-sons" });
      await stage.given.delivered({
        account: other,
        shop: "cedar-and-sons",
        on: "2027-04-10",
        lines: { "Peru San Ignacio": 1 },
      });
      const { bills } = await sam.call(listBusinessBills, { params: studio });
      return { sam, number: bills[0]?.number ?? "", total: bills[0]?.totalCents ?? 0 };
    };
    const pay = (b: Browser, number: string, totalCents: number, cardToken: string) =>
      b.ask(payBusinessBill, { params: { ...studio, number }, body: { cardToken, totalCents } });

    it("is one bill for two roasters, by card, and each of them gets its part", async () => {
      const { sam, number, total } = await billed();
      expect(total).toBe(12_485);
      const page = await sam.call(getBusinessBill, { params: { ...studio, number } });
      expect(page.items.map((i) => [i.shop, i.coffeeCents, i.taxCents])).toEqual([
        ["Blue Door Roasters", 6200, 93],
        ["Cedar & Sons Coffee", 6100, 92],
      ]);
      expect((await pay(sam, number, 12_000, "card_4242424242424242")).code).toBe("total_changed");
      expect((await pay(sam, number, total, "card_4000000000009995")).body).toEqual({
        status: "declined",
        because: "not_enough",
      });
      // From now on we file the tax here. Of these orders the shops still do.
      await stage.world.change("market", { slug: "chicago" }, { tax_filed_by: "eightblocks" });
      expect((await pay(sam, number, total, "card_4242424242424242")).body).toMatchObject({ status: "paid" });
      // Our part is 10% of the coffee, and the fee of the card is theirs: 2.9% and 30 cents, shared.
      expect(await ledger(["invoice_paid"])).toEqual({
        stripe_clearing: 12_485,
        roastery_payable: -(12_300 - 1230 - 392),
        sales_tax_for_shops: -185,
        commission_revenue: -1230,
        processing_fees: -392,
      });
      expect((await mail(SAM, "business_bill")).subject).toBe(`Invoice ${number} is paid. Thank you`);
      const ana = await stage.team("ana");
      const mine = await ana.call(getWholesaleBill, { params: { ...shop, number } });
      expect(mine).toMatchObject({ totalCents: 6293, payHere: true, state: { is: "paid" } });
      expect(mine.items).toHaveLength(1);
      expect(mine.gets).toMatchObject({ feeCents: 620 });
      expect((await pay(sam, number, total, "card_4242424242424242")).code).toBe("too_late");
      // Our books and theirs say the same.
      await at("2027-04-16T10:05:00Z");
      expect(stage.outside.alarm.rang.filter((a) => a.key.startsWith("books"))).toEqual([]);
    });

    it("takes some days from a bank account, and says so when the bank sends it back", async () => {
      const { sam, number, total } = await billed();
      expect((await pay(sam, number, total, "bank_6789")).body).toEqual({ status: "on_its_way" });
      expect((await sam.call(listBusinessBills, { params: studio })).bills[0]?.state.is).toBe("on_its_way");
      const payment = "pi_1";
      stage.outside.payments.finish(payment, "declined");
      await stage.settle();
      expect((await mail(SAM, "business_bill")).subject).toContain("did not get through");

      expect((await pay(sam, number, total, "bank_6789")).body).toEqual({ status: "on_its_way" });
      stage.outside.payments.finish(payment, "paid");
      await stage.settle();
      expect((await sam.call(listBusinessBills, { params: studio })).bills[0]).toMatchObject({
        state: { is: "paid", with: "bank" },
      });
      // 0.8% of $124.85 is a dollar.
      expect((await ledger(["invoice_paid"])).processing_fees).toBe(-100);
    });

    it("is owed again when a bank takes the money back weeks later", async () => {
      const { sam, number, total } = await billed();
      await pay(sam, number, total, "card_4242424242424242");
      const dispute = stage.outside.payments.disputed("pi_1", { reason: "insufficient_funds" });
      stage.outside.payments.bankDecides(dispute, "lost");
      await stage.settle();
      expect((await sam.call(listBusinessBills, { params: studio })).bills[0]).toMatchObject({
        state: { is: "due" },
        totalCents: total,
      });
      // The roasters give back what they got, and the fee of the bank is ours.
      const all = await ledger(["invoice_paid", "dispute"]);
      expect(all).toEqual({ stripe_clearing: -1500, dispute_costs: 1500 });
      expect(stage.outside.alarm.rang.map((a) => a.title)).toContain(
        "A bank took back the money for an invoice",
      );
      // Their news about the old payment comes once more. It has paid this invoice once, and not twice.
      stage.outside.payments.tell({ kind: "payment", paymentId: "pi_1" });
      await stage.settle();
      expect((await sam.call(listBusinessBills, { params: studio })).bills[0]?.state.is).toBe("due");
      expect((await pay(sam, number, total, "card_4242424242424242")).body).toMatchObject({ status: "paid" });
      expect(stage.outside.payments.moves.filter((m) => m.kind === "payment")).toHaveLength(2);
    });

    it("two colleagues pay it in the same second, each with a card: it is one payment", async () => {
      const { sam, number, total } = await billed();
      await sam.call(inviteColleague, { params: studio, body: { email: "kai@fullertonstudio.example" } });
      const letter = await mail("kai@fullertonstudio.example", "business_invite");
      const token = /\/business\/join\/([^\s"<)]+)/.exec(letter.text)?.[1] ?? "";
      const kai = await signIn("kai@fullertonstudio.example");
      await kai.call(acceptCompanyInvite, { params: { token }, body: {} });
      // Stripe takes its time, so the second one presses before the first one is done.
      stage.outside.payments.takesMs = 60;
      const answers = await Promise.all([
        pay(sam, number, total, "card_4242424242424242"),
        pay(kai, number, total, "card_5555555555554444"),
      ]);
      stage.outside.payments.takesMs = 0;
      expect(answers.map((a) => a.body)).toEqual([{ status: "paid" }, { status: "paid" }]);
      expect(stage.outside.payments.moves.filter((m) => m.kind === "payment")).toHaveLength(1);
      expect((await ledger(["invoice_paid"])).stripe_clearing).toBe(total);
    });

    it("stands still while a bank asks: what comes off now comes off the next one", async () => {
      const { sam, number, total } = await billed();
      const ana = await stage.team("ana");
      const asked = await pay(sam, number, total, "card_4000002500003155");
      expect(asked.body).toMatchObject({ status: "bank_asks" });
      const page = await sam.call(getBusinessBill, { params: { ...studio, number } });
      const delivery = page.items.find((i) => i.shop === "Blue Door Roasters")?.order ?? "";
      await ana.call(takeOffWholesale, {
        params: { ...shop, number: delivery },
        body: { coffeeCents: 1000, words: "Two pounds were missing." },
      });
      expect((await mail(SAM, "business_taken_off")).text).toContain("comes off the next one");
      const same = await sam.call(getBusinessBill, { params: { ...studio, number } });
      expect(same).toMatchObject({ totalCents: total, credits: [] });
      stage.outside.payments.finish("pi_1", "paid");
      await stage.settle();
      expect(await sam.call(getBusinessBill, { params: { ...studio, number } })).toMatchObject({
        state: { is: "paid" },
        totalCents: total,
      });
      expect((await ledger(["invoice_paid"])).stripe_clearing).toBe(total);
    });

    it("can change again when they never came back from their bank, and is paid later with another card", async () => {
      const { sam, number, total } = await billed();
      const ana = await stage.team("ana");
      await pay(sam, number, total, "card_4000002500003155");
      await stage.given.clock({ minutes: 40 });
      const page = await sam.call(getBusinessBill, { params: { ...studio, number } });
      const delivery = page.items.find((i) => i.shop === "Blue Door Roasters")?.order ?? "";
      await ana.call(takeOffWholesale, {
        params: { ...shop, number: delivery },
        body: { coffeeCents: 1000, words: "Two pounds were missing." },
      });
      const { totalCents } = await sam.call(getBusinessBill, { params: { ...studio, number } });
      expect(totalCents).toBe(total - 1015);
      expect((await pay(sam, number, totalCents, "card_4242424242424242")).body).toMatchObject({
        status: "paid",
      });
      expect((await ledger(["invoice_paid"])).stripe_clearing).toBe(totalCents);
    });

    it("goes out on the first of the month, is reminded of, and stops new orders after two weeks", async () => {
      const { sam, number } = await billed();
      const account = await stage.given.accountOf({ company: "fullerton-studio" });
      await at("2027-05-01T14:00:00Z");
      const sent = await mail(SAM, "business_bill");
      expect(sent.subject).toBe(`Invoice ${number} from Eight Blocks: $124.85`);
      expect(sent.text).toContain("April 2027");
      await at("2027-05-04T14:00:00Z");
      expect((await mail(SAM, "business_bill")).subject).toBe(`Invoice ${number} is 3 days late`);
      await at("2027-05-15T14:00:00Z");
      expect(stage.outside.alarm.rang.map((a) => a.title)).toContain("A business has not paid for two weeks");
      const no = await sam.ask(placeBusinessOrder, {
        params: studio,
        body: { lines: await lines({ [HOUSE]: 1 }), totalCents: 6293 },
      });
      expect([no.code, no.details.bill]).toEqual(["unpaid_bill", number]);
      // A regular order is a new order, too. Its next turn waits until the invoice is paid.
      const turns = async () =>
        (await sam.call(listBusinessRegulars, { params: studio })).regular.map((r) => r.state.is);
      await stage.given.regular({ account, everyWeeks: 1, firstOn: "2027-05-20", lines: { [HOUSE]: 1 } });
      expect(await turns()).toEqual(["looks_for_a_roast"]);
      const { bills } = await sam.call(listBusinessBills, { params: studio });
      await pay(sam, number, bills[0]?.totalCents ?? 0, "card_4242424242424242");
      await stage.given.clock({ minutes: 11 });
      expect(await turns()).toEqual(["next_is_planned"]);
      expect((await order(sam, { [HOUSE]: 1 })).orders).toHaveLength(1);
    });

    it("goes to the roaster itself for its own café, thirty days after each delivery, at no cost", async () => {
      await stage.given.suppliers();
      const { id } = await stage.given.ownAccount({
        name: "Corner Table Cafe",
        email: "orders@cornertable.example",
        certificateFrom: "2026-08-01",
      });
      await stage.given.delivered({
        account: id,
        on: "2027-03-12",
        lines: { [HOUSE]: 5, [BRAZIL]: 2 },
      });
      const ana = await stage.team("ana");
      const { bills } = await ana.call(listWholesaleBills, { params: shop });
      expect(bills).toMatchObject([
        {
          totalCents: 42_600,
          taxCents: 0,
          dueOn: "2027-04-11",
          state: { is: "late", days: 4 },
          payHere: false,
          mayRemind: true,
        },
      ]);
      const number = bills[0]?.number ?? "";
      const say = (what: "arrived" | "not_arrived" | "remind") =>
        ana.ask(setWholesaleBill, { params: { ...shop, number }, body: { what } });
      expect((await say("remind")).status).toBe(200);
      expect((await say("remind")).code).toBe("too_often");
      const letter = await mail("orders@cornertable.example", "business_bill");
      expect(letter.subject).toBe(`Invoice ${number} is 4 days late`);
      expect(letter.text).toContain("Check to Blue Door Roasters LLC");

      expect((await say("arrived")).status).toBe(200);
      expect((await ana.call(listWholesaleBills, { params: shop })).bills[0]).toMatchObject({
        state: { is: "paid", with: "outside" },
      });
      expect(await ledger(["invoice_paid"])).toEqual({});
      expect((await say("not_arrived")).status).toBe(200);
    });

    it("can be on its way to the roaster, when the café says so", async () => {
      await stage.given.suppliers();
      const { id } = await stage.given.ownAccount({
        name: "Oak Table Cafe",
        email: "hello@oaktable.example",
        payDays: 15,
        certificateFrom: "2026-11-15",
      });
      await stage.given.delivered({ account: id, on: "2027-04-02", lines: { [HOUSE]: 1 } });
      const invited = await mail("hello@oaktable.example", "business_invite");
      const token = /\/business\/join\/([^\s"<)]+)/.exec(invited.text)?.[1] ?? "";
      const oak = await signIn("hello@oaktable.example");
      const { slug } = await oak.call(acceptCompanyInvite, { params: { token }, body: {} });
      const { bills } = await oak.call(listBusinessBills, { params: { company: slug } });
      const params = { company: slug, number: bills[0]?.number ?? "" };
      const page = await oak.call(getBusinessBill, { params });
      expect(page).toMatchObject({
        payHere: false,
        payment: null,
        howToPay: expect.stringContaining("Check"),
      });
      expect(
        (
          await oak.ask(payBusinessBill, {
            params,
            body: { cardToken: "card_4242424242424242", totalCents: 6200 },
          })
        ).status,
      ).toBe(404);
      await oak.call(saidBillSent, { params });
      expect((await mail(ANA, "wholesale_money")).subject).toContain("Oak Table Cafe has paid invoice");
      const ana = await stage.team("ana");
      expect((await ana.call(listWholesaleBills, { params: shop })).bills[0]?.state.is).toBe("on_its_way");
    });

    it("gets lower when something was wrong, also when it is paid already", async () => {
      const { sam, number, total } = await billed();
      const ana = await stage.team("ana");
      const { items } = await ana.call(getWholesaleBill, { params: { ...shop, number } });
      const params = { ...shop, number: items[0]?.order ?? "" };
      const body = { coffeeCents: 2000, words: "One bag was torn." };
      expect((await ana.ask(takeOffWholesale, { params, body: { ...body, coffeeCents: 9000 } })).code).toBe(
        "invalid_request",
      );
      await ana.call(takeOffWholesale, { params, body });
      const { bills } = await sam.call(listBusinessBills, { params: studio });
      expect(bills[0]?.totalCents).toBe(total - 2030);
      expect((await mail(SAM, "business_taken_off")).subject).toContain("$20.30 less");

      await pay(sam, number, total - 2030, "card_4242424242424242");
      await stage.given.clock({ minutes: 2 });
      await ana.call(takeOffWholesale, { params, body: { ...body, coffeeCents: 1000 } });
      expect((await mail(SAM, "business_taken_off")).text).toContain("comes off the next one");
      const account = await stage.given.accountOf({ company: "fullerton-studio" });
      expect(account).toBeTruthy();
      await order(sam, { [HOUSE]: 1 });
      await at(FRIDAY);
      const { orders } = await ana.call(getWholesaleWeek, { params: shop, query: {} });
      await out(
        ana,
        orders.map((o) => o.number),
      );
      const next = await sam.call(listBusinessBills, { params: studio });
      expect(next.bills.find((b) => b.state.is === "grows")?.totalCents).toBe(6293 - 1015);
    });

    describe("what was taken off after it was paid", () => {
      /** Fifty dollars of the last bill, and two more deliveries that have not left yet. */
      const owed = async (coffeeCents: number) => {
        const { sam, number, total } = await billed();
        const ana = await stage.team("ana");
        await pay(sam, number, total, "card_4242424242424242");
        await stage.given.clock({ minutes: 2 });
        const off = (order: string, coffeeCents: number) =>
          ana.call(takeOffWholesale, {
            params: { ...shop, number: order },
            body: { coffeeCents, words: "The bag was torn." },
          });
        const { items } = await ana.call(getWholesaleBill, { params: { ...shop, number } });
        await off(items[0]?.order ?? "", coffeeCents);
        const open = async () =>
          (await sam.call(listBusinessBills, { params: studio })).bills.find((b) => b.state.is === "grows");
        return { sam, ana, off, open };
      };

      it("waits again when what it came off is worth nothing itself, and the bill is paid for another roaster", async () => {
        const { sam, ana, off, open } = await owed(5000);
        const [first = "", second = ""] = [
          ...(await order(sam, { [HOUSE]: 1 })).orders,
          ...(await order(sam, { [HOUSE]: 1 })).orders,
        ].map((o) => o.number);
        await at(FRIDAY);
        await out(ana, [first]);
        expect((await open())?.totalCents).toBe(6293 - 5075);
        await stage.given.delivered({
          account: await stage.given.accountOf({ company: "fullerton-studio", shop: "cedar-and-sons" }),
          shop: "cedar-and-sons",
          on: "2027-04-22",
          lines: { "Peru San Ignacio": 1 },
        });
        await off(first, 6200);
        const bill = await open();
        expect(bill?.totalCents).toBe(6192);
        await pay(sam, bill?.number ?? "", bill?.totalCents ?? 0, "card_4242424242424242");
        await stage.given.clock({ minutes: 2 });
        await out(ana, [second]);
        expect((await open())?.totalCents).toBe(6293 - 5075);
      });

      it("comes off as many bills as it takes, and nothing of them is owed", async () => {
        await stage.given.suppliers();
        const { id } = await stage.given.ownAccount({
          name: "Corner Table Cafe",
          email: "orders@cornertable.example",
        });
        await stage.given.delivered({ account: id, on: "2027-04-09", lines: { [HOUSE]: 3 } });
        const ana = await stage.team("ana");
        const bills = async () =>
          (await ana.call(listWholesaleBills, { params: shop })).bills.map((b) => [b.state.is, b.totalCents]);
        const [first] = (await ana.call(listWholesaleBills, { params: shop })).bills;
        const number = first?.number ?? "";
        await ana.call(setWholesaleBill, { params: { ...shop, number }, body: { what: "arrived" } });
        const { items } = await ana.call(getWholesaleBill, { params: { ...shop, number } });
        // In two parts, whose tax would be a cent too much if each was rounded alone.
        const off = { params: { ...shop, number: items[0]?.order ?? "" } };
        for (const coffeeCents of [3100, 15_500])
          await ana.call(takeOffWholesale, { ...off, body: { coffeeCents, words: "All of it was stale." } });
        const numbers: string[] = [];
        for (let n = 0; n < 4; n++)
          numbers.push(
            ...(
              await ana.call(typeWholesaleOrder, {
                params: { ...shop, id },
                body: { lines: await lines({ [HOUSE]: 1 }) },
              })
            ).numbers,
          );
        await at(FRIDAY);
        for (const one of numbers) expect((await out(ana, [one])).status).toBe(200);
        // Three of them are worth nothing, and on no list.
        expect((await bills()).sort()).toEqual([
          ["due", 6293],
          ["paid", 18_879],
        ]);
        // Nobody has paid for the first one, so nothing keeps it from being taken back.
        const params = { ...shop, number: numbers[0] ?? "" };
        expect((await ana.ask(wholesaleNotOut, { params })).status).toBe(200);
      });

      it("brings its tax back, also when nothing is taxed anymore", async () => {
        const { sam, ana, open } = await owed(1000);
        await stage.world.db.updateTable("company").set({ sells_it_on: true }).execute();
        await ana.call(changeBusinessAccount, {
          params: { ...shop, id: await stage.given.accountOf({ company: "fullerton-studio" }) },
          body: { pays: "here", certificateFrom: "2027-04-01", note: null },
        });
        const { orders } = await order(sam, { [HOUSE]: 1 });
        await at(FRIDAY);
        await out(
          ana,
          orders.map((o) => o.number),
        );
        const bill = await open();
        expect(bill?.totalCents).toBe(6200 - 1015);
        await pay(sam, bill?.number ?? "", bill?.totalCents ?? 0, "card_4242424242424242");
        const books = await ledger(["invoice_paid"]);
        expect(books.stripe_clearing).toBe(12_485 + 6200 - 1015);
        // Blue Door files its tax itself, so what it has to pay is less by the same fifteen cents.
        expect(-(books.sales_tax_for_shops ?? 0)).toBe(93 + 92 - 15);
      });
    });
  });

  describe("sales tax", () => {
    it("falls away for a café when the roaster holds its certificate, and comes back when it is too old", async () => {
      await stage.given.suppliers();
      await stage.given.company({
        email: SAM,
        name: "Fullerton Studio",
        kind: "cafe",
        sellsItOn: true,
        at: ["blue-door"],
      });
      const sam = await signIn(SAM);
      const taxNow = async () =>
        (await sam.call(priceSheet, { params: studio, body: { lines: await lines({ [HOUSE]: 1 }) } }))
          .taxCents;
      expect(await taxNow()).toBe(93);
      const ana = await stage.team("ana");
      const id = await stage.given.accountOf({ company: "fullerton-studio" });
      const change = (certificateFrom: string | null) =>
        ana.call(changeBusinessAccount, {
          params: { ...shop, id },
          body: { pays: "here", certificateFrom, note: null },
        });
      await change("2027-04-01");
      expect(await taxNow()).toBe(0);
      await change("2024-04-14");
      expect(await taxNow()).toBe(93);
    });

    it("waits for the paper: a café sends it, and each roaster looks at it before the tax falls away", async () => {
      await stage.given.suppliers();
      const wish = { email: SAM, name: "Fullerton Studio", at: ["blue-door"] };
      await stage.given.company(wish);
      const sam = await signIn(SAM);
      const send = (text: string) =>
        sam.send(pathOf(sendCertificate, { params: studio }), Buffer.from(text), "application/pdf");
      expect((await send("%PDF-1.4 the certificate of a studio")).statusCode).toBe(200);
      const mine = await sam.call(getCompany, { params: studio });
      // Whoever sends it says that they sell the coffee on.
      expect(mine).toMatchObject({ details: { sellsItOn: true }, resaleForm: "Form CRT-61" });
      expect(mine.certificate?.sentAt).toBe("2027-04-15T14:12:00.000Z");
      expect(mine.accounts[0]?.certificate).toEqual({ is: "waits" });
      expect((await mail(ANA, "wholesale_certificate")).text).toContain("Fullerton Studio");

      const ana = await stage.team("ana");
      const { accounts } = await ana.call(listBusinessAccounts, { params: shop });
      expect(accounts[0]?.newCertificate).toBe(true);
      const id = accounts[0]?.id ?? "";
      const look = async () => (await ana.call(getBusinessAccount, { params: { ...shop, id } })).certificate;
      const { orders } = await order(sam, { [HOUSE]: 1 });
      expect(await look()).toMatchObject({
        isNew: true,
        state: { is: "waits" },
        url: expect.stringContaining(".pdf"),
      });
      await ana.call(changeBusinessAccount, {
        params: { ...shop, id },
        body: { pays: "here", certificateFrom: "2027-04-02", note: null },
      });
      expect(await look()).toMatchObject({ isNew: false, state: { is: "counts", until: "2030-04-02" } });
      expect((await sam.call(getCompany, { params: studio })).accounts[0]?.certificate).toEqual({
        is: "counts",
        until: "2030-04-02",
      });
      // A new one is looked at anew. Until then the old one still counts.
      expect((await send("%PDF-1.4 a newer one")).statusCode).toBe(200);
      expect(await look()).toMatchObject({ isNew: true, state: { is: "counts" } });
      // Nobody else can send one for them.
      const leo = (await stage.customer("Leo")).browser;
      const url = pathOf(sendCertificate, { params: studio });
      expect((await leo.send(url, Buffer.from("%PDF-1.4 mine"), "application/pdf")).statusCode).toBe(404);
      // They ordered before the roaster had looked. It goes out now, and no tax stands on the invoice.
      await at(FRIDAY);
      await out(
        ana,
        orders.map((o) => o.number),
      );
      expect((await sam.call(listBusinessBills, { params: studio })).bills[0]?.totalCents).toBe(6200);
    });

    it("is told a month before a certificate runs out, once, to the café and to each roaster", async () => {
      await stage.given.suppliers();
      const at_ = ["blue-door", "cedar-and-sons"];
      await stage.given.company({
        email: SAM,
        name: "Fullerton Studio",
        kind: "cafe",
        sellsItOn: true,
        at: at_,
      });
      const THEO = "theo@cedarandsons.example";
      const team = { "blue-door": await stage.team("ana"), "cedar-and-sons": await stage.team("theo") };
      const type = async (of: keyof typeof team, certificateFrom: string) =>
        team[of].call(changeBusinessAccount, {
          params: { shop: of, id: await stage.given.accountOf({ company: "fullerton-studio", shop: of }) },
          body: { pays: "here", certificateFrom, note: null },
        });
      await type("blue-door", "2024-05-20");
      await type("cedar-and-sons", "2024-05-20");
      const sam = await signIn(SAM);
      const states = async () =>
        (await sam.call(getCompany, { params: studio })).accounts.map((a) => a.certificate.is);
      const heard = async (to: string) =>
        (await stage.mailsTo(to)).filter((m) => m.includes("certificate_ends")).length;

      await at("2027-04-19T15:00:00Z");
      expect([await states(), await heard(SAM), await heard(ANA)]).toEqual([["counts", "counts"], 0, 0]);
      await at("2027-04-20T15:00:00Z");
      expect(await states()).toEqual(["ends_soon", "ends_soon"]);
      const letter = await mail(SAM, "business_certificate_ends");
      expect(letter.subject).toBe("Your resale certificate runs out on May 20");
      expect(letter.text).toContain("Blue Door and Cedar & Sons have from you runs out on May 20, 2027");
      expect(letter.text).toContain("/business/fullerton-studio/details");
      expect((await mail(ANA, "wholesale_certificate_ends")).text).toContain(
        "We have asked Fullerton Studio for a new one.",
      );
      await at("2027-04-21T15:00:00Z");
      expect([await heard(SAM), await heard(ANA), await heard(THEO)]).toEqual([1, 1, 1]);

      // They send a new one. Blue Door types its day, and Cedar & Sons forgets it.
      await sam.send(
        pathOf(sendCertificate, { params: studio }),
        Buffer.from("%PDF-1.4 new"),
        "application/pdf",
      );
      expect(await states()).toEqual(["counts", "counts"]);
      await type("blue-door", "2027-04-21");
      await at("2027-05-20T15:00:00Z");
      expect(await states()).toEqual(["counts", "waits"]);
      const tax = async (of: string, coffee: string) =>
        (await sam.call(priceSheet, { params: studio, body: { lines: await lines({ [coffee]: 1 }, of) } }))
          .taxCents;
      expect(await tax("blue-door", HOUSE)).toBe(0);
      expect(await heard(SAM)).toBe(1);
    });

    it("tells a roaster that the new certificate is there already, and nothing to a café that has done its part", async () => {
      await stage.given.suppliers();
      await stage.given.company({
        email: SAM,
        name: "Fullerton Studio",
        kind: "cafe",
        sellsItOn: true,
        at: ["blue-door"],
      });
      const ana = await stage.team("ana");
      const id = await stage.given.accountOf({ company: "fullerton-studio" });
      await ana.call(changeBusinessAccount, {
        params: { ...shop, id },
        body: { pays: "here", certificateFrom: "2024-05-20", note: null },
      });
      const sam = await signIn(SAM);
      await sam.send(
        pathOf(sendCertificate, { params: studio }),
        Buffer.from("%PDF-1.4 new"),
        "application/pdf",
      );
      await at("2027-04-22T15:00:00Z");
      expect((await mail(ANA, "wholesale_certificate_ends")).text).toContain(
        "Fullerton Studio has sent a new one. Look at it and type the day on it",
      );
      expect(await stage.mailsTo(SAM)).not.toContain("business_certificate_ends");
      // Nobody looks at it, and the old one is over.
      await at("2027-05-21T15:00:00Z");
      const page = await ana.call(getBusinessAccount, { params: { ...shop, id } });
      expect(page.certificate).toMatchObject({ state: { is: "waits" }, isNew: true });
    });

    it("is there again when the company says that it drinks the coffee itself", async () => {
      await stage.given.suppliers();
      await stage.given.ownAccount({
        name: "Corner Table Cafe",
        email: "orders@cornertable.example",
        certificateFrom: "2026-08-01",
      });
      const invited = await mail("orders@cornertable.example", "business_invite");
      const token = /\/business\/join\/([^\s"<)]+)/.exec(invited.text)?.[1] ?? "";
      const cafe = await signIn("orders@cornertable.example");
      const { slug } = await cafe.call(acceptCompanyInvite, { params: { token }, body: {} });
      const { details } = await cafe.call(getCompany, { params: { company: slug } });
      await cafe.call(changeCompany, {
        params: { company: slug },
        body: { ...details, sellsItOn: false, overruled: true },
      });
      const body = { lines: await lines({ [HOUSE]: 1 }) };
      expect((await cafe.call(priceSheet, { params: { company: slug }, body })).taxCents).toBeGreaterThan(0);
    });
  });
});
