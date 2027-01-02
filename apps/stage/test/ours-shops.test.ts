import * as contracts from "@eightblocks/contracts";
import {
  answerShopOpening,
  claimForPerson,
  decidePaper,
  doForShop,
  type EndpointSpec,
  endWithShop,
  findRoastery,
  getAgreement,
  getLeaving,
  getOurShop,
  getRoaster,
  getShopMenu,
  getWeek,
  getWork,
  holdShop,
  type InputOf,
  letUsLook,
  listOurShops,
  releaseShop,
  saveOurListing,
  setBalance,
  setShopPlan,
  signAgreement,
  startClaim,
  takeNoticeBack,
} from "@eightblocks/contracts";
import { sql } from "kysely";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { adminUrl, type Browser, type StageForTest, startStage } from "./harness";

// What we do with a shop ourselves (Web 10.7, 10.8): look at its papers, let it open, set its fees, stop its orders, end the
// work with it, and let it come back. Today is Thursday, April 15, 2027.

const HALSTED = "halsted-street-coffee";
const ANA = "ana@bluedoorroasters.example";
const GUJI = "blue-door/ethiopia-guji-hambela";
const BEN = "ben@halsted-street.example";
const at10 = (day: string) => `${day}T15:05:00Z`;

describe.skipIf(!adminUrl)("our own pages, the shops", () => {
  let stage: StageForTest;
  beforeEach(async () => {
    stage = await startStage();
  });
  afterEach(async () => {
    expect(stage.problems).toEqual([]);
    await stage.close();
  });
  const as = async (email: string, name?: string): Promise<Browser> => {
    const { person } = await stage.given.signedIn({ email, ...(name ? { name } : {}) });
    return stage.browser().signIn(person);
  };
  const one = async (us: Browser, slug: string) => us.call(getOurShop, { params: { slug } });
  /** The plan that this order was sold with. */
  const planOfOrder = async (email: string) => {
    const { number } = await stage.given.order({ email, lines: [{ coffee: GUJI }] });
    const row = await stage.world.db
      .selectFrom("orders")
      .select("fee_snapshot")
      .where("number", "=", number)
      .executeTakeFirstOrThrow();
    return (row.fee_snapshot as { planCode: string }).planCode;
  };
  const mail = async (to: string, template: string) =>
    (await stage.given.mails({ to })).find((m) => m.template === template);
  const log = async () =>
    (await stage.world.db.selectFrom("audit_log").select("action").orderBy("id").execute()).map(
      (l) => l.action,
    );

  it("lists the shops with how they do, and what waits for us first", async () => {
    await stage.given.almostOpen({ listing: HALSTED, email: BEN, name: "Ben Cole" });
    const order = await stage.given.order({ email: "dana@example.com", lines: [{ coffee: GUJI }] });
    await stage.given.until({ number: order.number, status: "handed_over" });
    const jamie = await stage.us("jamie");
    const page = await jamie.call(listOurShops, { query: {} });
    expect(page.counts).toEqual({ all: 4, waiting: 1, open: 3, paused: 0, setting_up: 0, left: 0 });
    expect(page.shops[0]).toMatchObject({
      slug: HALSTED,
      state: { is: "waits_for_us" },
      plan: { name: "Early partner" },
      onTimeBps: null,
      bank: "none",
    });
    expect(page.shops.find((s) => s.slug === "blue-door")).toMatchObject({
      state: { is: "open" },
      plan: { code: "partner", name: "Early partner" },
      orders: 1,
      onTimeBps: 10_000,
      problems: 0,
    });
    const waiting = await jamie.call(listOurShops, { query: { show: "waiting" } });
    expect(waiting.shops.map((s) => s.slug)).toEqual([HALSTED]);
    const dana = await stage.customer();
    expect((await dana.browser.ask(listOurShops, { query: {} })).status).toBe(404);
  });

  it("looks at the papers once, and says yes only when nothing is missing", async () => {
    await stage.given.almostOpen({ listing: HALSTED, email: BEN, name: "Ben Cole" });
    const jamie = await stage.us("jamie");
    const page = await one(jamie, HALSTED);
    expect(page).toMatchObject({
      inList: { is: "waits_for_us" },
      state: { is: "setting_up" },
      opening: { on: "2027-04-19", by: "Ben Cole", answer: null },
      missing: ["license"],
      business: { legalName: "Ben Cole LLC", taxAccount: "4417-2201", region: "IL" },
      tax: { town: "Chicago", coffeeBps: 150, otherBps: 1050 },
      coffees: { published: 1, drafts: 0, withoutTaste: 0, withoutPrice: 0 },
      agreement: { name: "Ben Cole", title: "Owner", isNewest: true },
      bank: { connected: false, days: 14, firstOrderOn: null },
      plan: {
        code: "partner",
        from: "2027-04-19",
        until: "2027-10-18",
        next: { on: "2027-10-19", name: "Standard" },
      },
      team: [{ email: BEN, role: "owner" }],
      notice: null,
    });
    expect(page.hints.length).toBeGreaterThan(3);
    const [paper] = page.papers;
    expect(paper).toMatchObject({ kind: "retail_food", state: { is: "waits", until: "2028-01-15" } });

    const params = { slug: HALSTED };
    const early = await jamie.ask(answerShopOpening, { params, body: { yes: true } });
    expect(early.details).toEqual({ why: "missing", missing: ["license"] });
    await jamie.call(decidePaper, {
      params: { id: paper?.id ?? "" },
      body: { yes: true, kind: "retail_food", until: "2027-12-31" },
    });
    expect((await one(jamie, HALSTED)).license).toEqual({ approved: true, validUntil: "2027-12-31" });

    // Something has to change first. The owner reads exactly this, and sends it again.
    await jamie.call(answerShopOpening, {
      params,
      body: { yes: false, change: "The photo of the Kenya is dark." },
    });
    expect((await mail(BEN, "not_open_yet"))?.text).toContain("The photo of the Kenya is dark.");
    expect((await jamie.ask(answerShopOpening, { params, body: { yes: true } })).code).toBe("too_late");
    expect(await log()).toEqual(["claim_yes", "license_yes", "opening_no"]);
  });

  it("gives a shop that is not open yet something cheaper, and what it signed comes after it", async () => {
    await stage.given.almostOpen({ listing: HALSTED, email: BEN, name: "Ben Cole" });
    await stage.given.paper({ shop: HALSTED });
    const mike = await stage.us();
    const params = { slug: HALSTED };
    const body = (plan: string, from: string, until: string | null) => ({
      params,
      body: { plan, from, until },
    });
    const jamie = await stage.us("jamie");
    expect((await jamie.ask(setShopPlan, body("friend_trial", "2027-04-15", null))).status).toBe(403);
    expect((await mike.ask(setShopPlan, body("standard", "2027-04-19", null))).details).toEqual({
      why: "signed",
    });
    await mike.call(setShopPlan, body("friend_trial", "2027-04-19", "2027-05-31"));
    expect((await one(mike, HALSTED)).given).toEqual({
      name: "Trial, free",
      from: "2027-04-19",
      until: "2027-05-31",
    });
    await mike.call(answerShopOpening, { params, body: { yes: true } });
    await stage.given.clock({ to: "2027-04-19T15:00:00Z" });
    expect(await one(await stage.us(), HALSTED)).toMatchObject({
      state: { is: "open" },
      plan: { code: "friend_trial", until: "2027-05-31", next: { on: "2027-06-01", name: "Early partner" } },
    });
    await stage.given.clock({ to: "2027-06-02T15:00:00Z" });
    expect(await one(await stage.us(), HALSTED)).toMatchObject({
      plan: { code: "partner", until: "2027-10-18", next: { on: "2027-10-19", name: "Standard" } },
    });
  });

  it("lowers a fee today, and raises one only 30 days after the letter", async () => {
    const mike = await stage.us();
    const params = { slug: "blue-door" };
    const set = (plan: string, from: string, until: string | null = null) =>
      mike.ask(setShopPlan, { params, body: { plan, from, until } });
    expect(await planOfOrder("dana@example.com")).toBe("partner");

    const soon = await set("standard", "2027-04-20");
    expect(soon.details).toEqual({ why: "notice", firstDay: "2027-05-15" });
    expect((await set("standard", "2027-04-01")).details).toEqual({ why: "days" });

    // Two weeks for free, and then what it had before.
    await set("friend_trial", "2027-04-15", "2027-04-28");
    expect(await planOfOrder("lee@example.com")).toBe("friend_trial");
    const down = await mail(ANA, "fee_changes");
    expect(down?.subject).toBe("Your fees go down today");
    expect(down?.text).toContain("0% on a customer’s first order that we bring until Apr 28, then 20%");
    expect(down?.text).not.toContain("Give notice");
    await stage.given.clock({ to: at10("2027-04-16") });
    expect((await mail(ANA, "fee_changes"))?.subject).toBe("Your free trial ends on Apr 28");
    await stage.given.clock({ to: at10("2027-04-29") });
    expect(await planOfOrder("nina@example.com")).toBe("partner");

    const again = await stage.us();
    const dear = await again.ask(setShopPlan, {
      params,
      body: { plan: "standard", from: "2027-05-29", until: null },
    });
    expect(dear.status).toBe(200);
    const up = (await stage.given.mails({ to: ANA })).find((m) => m.subject.includes("early partner ends"));
    expect(up?.subject).toBe("Your time as an early partner ends on May 28");
    expect(up?.text).toContain("before May 29, and today’s rate stays until your last order.");
    expect((await one(again, "blue-door")).plan).toMatchObject({
      code: "partner",
      until: "2027-05-28",
      next: { on: "2027-05-29", name: "Standard" },
    });
    // A day later we think again, and she hears that as well. Then it comes after all, with a letter of its own.
    for (const plan of ["partner", "standard", "standard"]) {
      const body = { plan, from: "2027-05-29", until: null };
      await again.call(setShopPlan, { params, body });
    }
    await stage.settle();
    expect((await stage.mailsTo(ANA)).slice(-3)).toEqual(["fee_changes", "fees_stay", "fee_changes"]);
    // The clock job does not write the same thing a second time.
    await stage.given.clock({ to: at10("2027-04-30") });
    // It may end sooner than we said, also in the last 30 days, and the letter about it says so.
    const body = { plan: "standard", from: "2027-05-29", until: "2027-06-30" };
    await (await stage.us()).call(setShopPlan, { params, body });
    await stage.given.clock({ to: at10("2027-05-28") });
    expect(await planOfOrder("omar@example.com")).toBe("partner");
    await stage.given.clock({ to: at10("2027-05-29") });
    expect(await planOfOrder("kai@example.com")).toBe("standard");
    expect((await stage.mailsTo(ANA)).filter((t) => t === "fee_changes")).toHaveLength(5);
    expect((await mail(ANA, "fee_changes"))?.text).toContain("until Jun 30");
  });

  it("whoever gives notice keeps today's fee until the last order", async () => {
    await stage.given.feesUntil({ shop: "blue-door", until: "2027-04-21" });
    const mike = await stage.us();
    await mike.call(endWithShop, {
      params: { slug: "blue-door" },
      body: { because: "We looked at it together, and it does not fit.", atOnce: false },
    });
    await stage.given.clock({ to: at10("2027-04-23") });
    expect(await planOfOrder("dana@example.com")).toBe("partner");
  });

  it("stops new orders with a reason, and lets them go on", async () => {
    const mike = await stage.us("jamie");
    const params = { slug: "blue-door" };
    await mike.call(holdShop, {
      params,
      body: { note: "Your phone number does not answer. Call us, please." },
    });
    const ana = await stage.team("ana");
    const work = await ana.call(getWork, { params: { shop: "blue-door" } });
    expect(work).toMatchObject({
      state: {
        is: "held",
        because: "us",
        note: "Your phone number does not answer. Call us, please.",
      },
    });
    expect((await mail(ANA, "orders_held"))?.text).toContain("Your phone number does not answer.");
    expect(await one(mike, "blue-door")).toMatchObject({
      inList: { is: "held" },
      held: { because: "us", by: "Jamie Cole" },
    });
    // The night does not open it.
    await stage.given.clock({ days: 1 });
    expect((await one(await stage.us(), "blue-door")).state.is).toBe("held");

    // The license ran out in the meantime, so our yes alone is not enough.
    await stage.given.license({ shop: "blue-door", until: "2027-04-15" });
    const again = await stage.us();
    const { stillHeld } = await again.call(releaseShop, { params, body: { because: "They called" } });
    expect(stillHeld).toBe("license_ran_out");
    await stage.given.license({ shop: "blue-door", until: "2028-04-15" });
    await stage.given.clock({ days: 1 });
    expect((await ana.call(getWork, { params: { shop: "blue-door" } })).state.is).toBe("open");

    const third = await stage.us();
    await third.call(holdShop, { params, body: { note: "One more thing." } });
    await third.call(releaseShop, { params, body: { because: "Solved" } });
    expect((await third.ask(releaseShop, { params, body: { because: "Twice" } })).code).toBe(
      "changed_meanwhile",
    );
    expect(await mail(ANA, "orders_go_on")).toBeDefined();
  });

  it("ends the work with a shop: 30 days after the letter, and only we take it back", async () => {
    const mike = await stage.us();
    const params = { slug: "blue-door" };
    const jamie = await stage.us("jamie");
    const body = { because: "Four of ten orders were late, and three calls did not help.", atOnce: false };
    expect((await jamie.ask(endWithShop, { params, body })).status).toBe(403);
    expect(await mike.call(endWithShop, { params, body })).toEqual({ lastOrderOn: "2027-05-15" });
    const letter = await mail(ANA, "notice_from_us");
    expect(letter?.subject).toBe("We stop working with Blue Door Roasters on Sat, May 15");
    expect(letter?.text).toContain("three calls did not help");
    const ana = await stage.team("ana");
    const door = { params: { shop: "blue-door" } };
    expect(await ana.call(getLeaving, door)).toMatchObject({ givenOn: "2027-04-15", fromUs: body.because });
    expect((await ana.ask(takeNoticeBack, door)).status).toBe(403);
    // Until the last day nothing changes.
    expect((await ana.call(getWork, door)).state.is).toBe("open");
    expect((await one(mike, "blue-door")).inList.is).toBe("leaving");

    await mike.call(doForShop, { params, body: { what: "notice_back", because: "They hired somebody" } });
    expect((await ana.call(getLeaving, door)).givenOn).toBeNull();
    expect(await mail(ANA, "notice_taken_back")).toBeDefined();

    await stage.given.clock({ minutes: 5 });
    // Somebody could be hurt: this minute, and the page of the shop goes when everything is paid.
    await mike.call(endWithShop, { params, body: { because: "The license was not real.", atOnce: true } });
    expect((await ana.call(getWork, door)).state.is).toBe("held");
    expect((await stage.given.mails({ to: ANA }))[0]?.subject).toBe(
      "We stop working with Blue Door Roasters today",
    );
    // The letter with the dates is enough. No second one says that orders are paused.
    expect(await mail(ANA, "orders_held")).toBeUndefined();
    await stage.given.clock({ to: at10("2027-04-16") });
    await stage.given.clock({ days: 1 });
    const page = await visitorSees("blue-door");
    expect(page).toMatchObject({ kind: "listing", photos: [] });

    // They come back later, sign again, and nobody has to claim the page.
    const later = await stage.us();
    expect((await one(later, "blue-door")).inList.is).toBe("left");
    await later.call(doForShop, {
      params,
      body: { what: "come_back", because: "A new owner with a license" },
    });
    const back = await one(later, "blue-door");
    expect(back).toMatchObject({ state: { is: "page_only" }, agreement: null, plan: null, notice: null });
    expect((await ana.call(getWork, door)).state.is).toBe("page_only");
    // It is the version that she had signed the first time.
    const a = await ana.call(getAgreement, door);
    expect(a.signed).toBeNull();
    await ana.call(signAgreement, {
      ...door,
      body: { version: a.version, plan: a.offer.plan, name: "Ana Reyes", title: "Owner", agrees: true },
    });
    expect((await ana.call(getAgreement, door)).signed).toMatchObject({ version: a.version });
  });

  it("takes a page back that somebody should not have, and the right owner claims it", async () => {
    const eve = await as("eve@example.com", "Eve Stone");
    await stage.given.claims({
      listing: HALSTED,
      email: "eve@example.com",
      name: "Eve Stone",
      how: "license",
    });
    await stage.given.claim({ listing: HALSTED });
    const door = { params: { shop: HALSTED } };
    expect((await eve.call(getWork, door)).role).toBe("owner");
    const mike = await stage.us();
    const params = { slug: HALSTED };
    const no = await mike.ask(doForShop, {
      params: { slug: "blue-door" },
      body: { what: "free_page", because: "Test" },
    });
    expect(no.details).toEqual({ why: "has_sold" });
    await mike.call(doForShop, {
      params,
      body: { what: "free_page", because: "The license you sent belongs to somebody else." },
    });
    await stage.settle();
    expect((await eve.ask(getWork, door)).status).toBe(404);
    expect((await mail("eve@example.com", "page_taken_back"))?.text).toContain("belongs to somebody else");
    // What stands on the page is what she had typed. So nobody finds it, and she cannot take it again, before we have compared it.
    const found = async () =>
      (await stage.browser().call(findRoastery, { query: { q: "halsted" } })).found.map((l) => l.hasOwner);
    expect(await found()).toEqual([]);
    const place = { street: "2200 N Halsted St", town: "Chicago", postalCode: "60614", area: "", hours: "" };
    const reach = {
      phone: "(773) 555-0118",
      website: "halsted-street.example",
      instagram: "",
      contactEmail: "",
    };
    const sells = { prices: null, freeShippingFromCents: null, sellsOnline: null, pickup: null };
    const notes = { roastNote: "", sourceNote: "", ourNote: "" };
    const facts = { name: "Halsted Street Coffee", ...place, ...reach, ...sells, ...notes };
    await mike.call(saveOurListing, { params, body: { facts, isChecked: true } });
    expect(await found()).toEqual([false]);
    const ben = await as(BEN, "Ben Cole");
    const { id } = await ben.call(startClaim, {
      body: { listing: HALSTED, name: "Ben Cole", says: "owner" },
    });
    await ben.call(claimForPerson, { params: { id }, body: { method: "instagram" } });
    await stage.given.claim({ listing: HALSTED });
    expect((await ben.call(getWork, door)).role).toBe("owner");
    const rows = await stage.world.db
      .selectFrom("roastery")
      .select("slug")
      .where(sql`slug like 'halsted%'`, "=", true)
      .execute();
    expect(rows).toHaveLength(2);
  });

  it("reads the owner's own pages while the owner allows it, and changes nothing", async () => {
    const ana = await stage.team("ana");
    const mike = await stage.us();
    const door = { params: { shop: "blue-door" } };
    expect((await mike.ask(getWork, door)).status).toBe(404);
    const { until } = await ana.call(letUsLook, { ...door, body: { yes: true } });
    expect((await one(mike, "blue-door")).lookUntil).toBe(until);
    expect(await mike.call(getWork, door)).toMatchObject({ role: "accountant", lookingUntil: until });
    expect((await ana.call(getWork, door)).lookingUntil).toBeNull();
    // Every page that needs only the shop, the same as the owner sees it.
    const pages = (Object.values(contracts) as EndpointSpec[]).filter(
      (e) => e?.method === "GET" && e.door === "numbers" && /^\/[^:]*:shop[^:]*$/.test(e.path),
    );
    expect(pages.length).toBeGreaterThan(25);
    for (const page of pages) {
      const input = { ...door, query: {} } as InputOf<typeof page>;
      const [theirs, ours] = [await ana.ask(page, input), await mike.ask(page, input)];
      expect([page.id, ours.status]).toEqual([page.id, page.id === "getEverything" ? 404 : theirs.status]);
    }
    const typed = await mike.ask(setBalance, { ...door, body: { cents: 100_000 } });
    expect(typed.status).toBe(404);
    // A stranger, and one of us without a passkey of today, see nothing.
    expect((await (await stage.customer()).browser.ask(getWeek, { ...door, query: {} })).status).toBe(404);
    // Each page once a day, with the name of who looked.
    const looks = (await one(mike, "blue-door")).history;
    expect(looks[0]).toMatchObject({ what: "looked_at_numbers", by: "Mike Son" });
    expect(await log()).toHaveLength(pages.length - 1);
    // On a phone the menu leads there. It says numbers, and no customers.
    expect(await mike.call(getShopMenu, door)).toMatchObject({
      day: null,
      people: null,
      scans: expect.any(Number),
    });
    await ana.call(letUsLook, { ...door, body: { yes: false } });
    expect((await mike.ask(getWeek, { ...door, query: {} })).status).toBe(404);
  });

  const visitorSees = async (shop: string) =>
    stage.browser().call(getRoaster, { params: { shop }, query: {} });
});
