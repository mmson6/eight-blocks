import { readFileSync } from "node:fs";
import path from "node:path";
import {
  addCoffee,
  answerDetails,
  answerShopOpening,
  askToOpen,
  callForClaim,
  claimForPerson,
  closeBusinessAccount,
  doForShop,
  findRoastery,
  getAgreement,
  getBank,
  getClaim,
  getCoffee,
  getDetailsCheck,
  getLeaving,
  getPageOfShop,
  getPlace,
  getRoaster,
  getSetup,
  getWork,
  giveNotice,
  joinWaitlist,
  listBusinessBills,
  listingSeen,
  lookForWord,
  pathOf,
  pauseShop,
  payBusinessBill,
  resumeShop,
  saveBusiness,
  savePageOfShop,
  savePlace,
  saveRoastDay,
  sendClaimCode,
  sendClaimPaper,
  sendLicense,
  sendShopPaper,
  signAgreement,
  startClaim,
  suggestRoastery,
  takeNoticeBack,
  typeClaimCode,
} from "@eightblocks/contracts";
import { sql } from "kysely";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { adminUrl, type Browser, type StageForTest, startStage } from "./harness";

// From a public page to a shop that takes orders, and staying one (Web group 6, 9.6, 9.9), over HTTP and on a real
// database. Today is Thursday, April 15, 2027, 9:12 in the morning. Halsted Street Coffee has a page and no owner.

const listing = "halsted-street-coffee";
const SHOP_MAIL = "hello@halsted-street.example";
const claimOf = { params: { listing } };
const params = { shop: listing };
const door = { params: { shop: "blue-door" } };
const ANA = "ana@bluedoorroasters.example";
const at = (hours: number, minutes = 0) => hours * 60 + minutes;
const photo = readFileSync(path.resolve(import.meta.dirname, "../../../assets/demo/counter.jpg"));

describe.skipIf(!adminUrl)("a roastery joins", () => {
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
  const ben = () => as("ben@halsted-street.example", "Ben Cole");
  const start = async (b: Browser, says: "owner" | "works_there" = "owner") =>
    (await b.call(startClaim, { body: { listing, name: "Ben Cole", says } })).id;
  /** The six numbers in the newest email to the shop. */
  const codeIn = async (): Promise<string> => {
    const mail = (await stage.given.mails({ to: SHOP_MAIL })).find((m) => m.template === "claim_code");
    return (
      /\b(\d{3})\s?(\d{3})\b/
        .exec(mail?.subject ?? "")
        ?.slice(1)
        .join("") ?? ""
    );
  };
  const upload = async (b: Browser, url: string): Promise<string> => {
    const answer = await b.send(url, photo, "image/jpeg");
    expect(answer.statusCode).toBe(200);
    return (answer.json() as { id: string }).id;
  };
  /** Ben has the page. */
  const claimed = async (): Promise<Browser> => {
    const b = await ben();
    const id = await start(b);
    await b.call(sendClaimCode, { params: { id } });
    await b.call(typeClaimCode, { params: { id }, body: { code: await codeIn() } });
    return b;
  };
  /** Everything an owner does before the last button. */
  const prepared = async (): Promise<Browser> => {
    const b = await claimed();
    await b.call(saveBusiness, {
      params,
      body: {
        legalName: "Halsted Street Coffee LLC",
        address: "2200 N Halsted St, Chicago, IL 60614",
        taxAccount: "4417-2201",
      },
    });
    const paper = await upload(b, pathOf(sendShopPaper, { params }));
    await b.call(sendLicense, {
      params,
      body: { kind: "retail_food", number: "2901177", upload: paper, until: "2028-01-15" },
    });
    await b.call(savePlace, { params, body: { pickup: true } });
    const day = await b.call(saveRoastDay, {
      params,
      body: {
        weekday: 2,
        closesDaysBefore: 1,
        closesAt: at(18),
        pickupDaysAfter: 1,
        pickupAt: at(9),
        boxesDaysAfter: 1,
        coffees: [],
      },
    });
    await b.call(addCoffee, {
      params,
      body: { name: "Kenya Karimikui", taste: "fruity_bright", cents: 2300, days: [day.id], publish: true },
    });
    const a = await b.call(getAgreement, { params });
    await b.call(signAgreement, {
      params,
      body: { version: a.version, plan: a.offer.plan, name: "Ben Cole", title: "Owner", agrees: true },
    });
    return b;
  };

  it("who signs in with the address on their website needs no second code", async () => {
    const b = await as(SHOP_MAIL, "Ben Cole");
    expect(await b.call(startClaim, { body: { listing, name: "Ben Cole", says: "owner" } })).toMatchObject({
      step: "yours",
      shop: listing,
    });
    expect(await stage.mailsTo(SHOP_MAIL)).toEqual(["page_is_yours"]);
    // With nobody to ask, whoever proves it has the page.
    const other = await as("hello@kedzie-roasting.example");
    const { step } = await other.call(startClaim, {
      body: { listing: "kedzie-roasting-works", name: "Kay", says: "works_there" },
    });
    expect(step).toBe("yours");
  });

  it("a page without orders shows what its owner writes, and counts who looked", async () => {
    const seen = (kind: "view" | "outbound_click" | "directions_click") =>
      stage.browser().call(listingSeen, { params: { listing }, body: { kind } });
    await seen("view");
    await seen("view");
    await seen("outbound_click");
    const b = await claimed();
    await b.call(savePageOfShop, {
      params,
      body: {
        story: "We roast on Mondays, behind the counter.",
        website: "halsted-street.example/coffee",
        prices: { fromCents: 1800, untilCents: 2500 },
      },
    });
    await b.call(savePlace, { params, body: { hours: [{ weekday: 1, opens: at(7), closes: at(12) }] } });
    expect(await stage.browser().call(getRoaster, { params, query: {} })).toMatchObject({
      kind: "listing",
      confirmedOn: "2027-04-15",
      story: "We roast on Mondays, behind the counter.",
      website: "https://halsted-street.example/coffee",
      prices: { from: 1800, until: 2500 },
      hours: [{ weekday: 1, opens: at(7), closes: at(12) }],
      seller: { legalName: null },
    });
    const wrong = { params, body: { prices: { fromCents: 2500, untilCents: 1800 } } };
    expect((await b.ask(savePageOfShop, wrong)).status).toBe(400);
    expect((await b.call(getPageOfShop, { params })).seen).toMatchObject({ month: "2027-03-01", views: 0 });
    await stage.given.clock({ to: "2027-05-03T15:00:00Z" });
    expect(await b.call(getPageOfShop, { params })).toMatchObject({
      seen: { month: "2027-04-01", views: 2, website: 1, directions: 0, asked: 0 },
      protected: false,
      protectedUntil: null,
      confirmedOn: "2027-04-15",
    });
  });

  it("a code to the address on their website, and the page is theirs", async () => {
    const seen = await stage.browser().call(getClaim, claimOf);
    // Nobody reads the whole address or number here.
    expect(seen.ways).toMatchObject({ website: "halsted-street.example" });
    expect(JSON.stringify(seen)).not.toContain(SHOP_MAIL);
    expect(JSON.stringify(seen)).not.toContain("555-0118");
    expect(seen).toMatchObject({ owner: null, mine: null, shop: null });
    expect(
      (await stage.browser().ask(startClaim, { body: { listing, name: "Ben", says: "owner" } })).status,
    ).toBe(401);

    const b = await ben();
    const id = await start(b);
    await b.call(sendClaimCode, { params: { id } });
    const code = await codeIn();
    expect(code).toMatch(/^\d{6}$/);
    const type = (typed: string) => b.ask(typeClaimCode, { params: { id }, body: { code: typed } });
    const wrong = await type(code === "000000" ? "111111" : "000000");
    expect([wrong.code, wrong.details]).toEqual(["code_wrong", { left: 4 }]);
    // Somebody else cannot type it.
    const other = await as("eve@example.com");
    expect((await other.ask(typeClaimCode, { params: { id }, body: { code } })).status).toBe(404);
    expect((await b.ask(getWork, { params })).status).toBe(404);

    expect((await type(` ${code.slice(0, 3)} ${code.slice(3)}`)).body).toEqual({
      id,
      step: "yours",
      shop: listing,
    });
    expect(await b.call(getWork, { params })).toMatchObject({
      state: { is: "page_only" },
      role: "owner",
    });
    expect((await b.call(getPlace, { params })).hours).toHaveLength(7);
    expect(await stage.mailsTo("ben@halsted-street.example")).toEqual(["page_is_yours"]);
    expect(await b.call(getClaim, claimOf)).toMatchObject({ shop: listing, mine: { step: "yours" } });
    expect((await type(code)).code).toBe("too_late");
    expect((await stage.browser().call(findRoastery, { query: { q: "halsted" } })).found[0]?.hasOwner).toBe(
      true,
    );
  });

  it("five tries, fifteen minutes, a minute between two codes, and three a day", async () => {
    const b = await ben();
    const id = await start(b);
    const send = () => b.ask(sendClaimCode, { params: { id } });
    const type = (code: string) => b.ask(typeClaimCode, { params: { id }, body: { code } });
    await send();
    expect((await send()).details).toEqual({ why: "a_minute" });
    const code = await codeIn();
    for (let n = 0; n < 4; n++) expect((await type("12")).code).toBe("code_wrong");
    expect((await type("12")).code).toBe("code_ended");
    expect((await type(code)).code).toBe("code_ended");

    await stage.given.clock({ minutes: 2 });
    await send();
    const second = await codeIn();
    await stage.given.clock({ minutes: 16 });
    expect((await type(second)).code).toBe("code_ended");
    expect((await send()).status).toBe(200);
    await stage.given.clock({ minutes: 2 });
    expect((await send()).details).toEqual({ why: "many" });
    await stage.given.clock({ days: 1 });
    expect((await send()).status).toBe(200);
  });

  it("a voice reads the code to the public number, now or when they open", async () => {
    const b = await ben();
    const id = await start(b);
    await b.call(callForClaim, { params: { id }, body: {} });
    await stage.settle();
    const [now] = await stage.given.calls();
    expect(now).toMatchObject({ to: "(773) 555-0118", shop: "Halsted Street Coffee" });
    expect((await b.call(getClaim, claimOf)).mine).toMatchObject({
      method: "phone_code",
      step: "wait_for_proof",
    });

    // Tomorrow at eight. Nobody rings before.
    await stage.given.clock({ minutes: 2 });
    await b.call(callForClaim, { params: { id }, body: { at: "2027-04-16T13:00:00Z" } });
    await stage.given.clock({ to: "2027-04-16T12:55:00Z" });
    expect(await stage.given.calls()).toHaveLength(1);
    await stage.given.clock({ to: "2027-04-16T13:01:00Z" });
    const [later, ...rest] = await stage.given.calls();
    expect(rest).toHaveLength(1);
    await b.call(typeClaimCode, { params: { id }, body: { code: later?.code ?? "" } });
    expect((await b.call(getWork, { params })).role).toBe("owner");
    expect((await b.ask(callForClaim, { params: { id }, body: { at: "2027-04-01T13:00:00Z" } })).code).toBe(
      "too_late",
    );
  });

  it("an answer gets lost on its way to us: the letter that arrived stays right, and a phone that rings twice says the same", async () => {
    const b = await ben();
    const id = await start(b);
    const type = (code: string) => b.ask(typeClaimCode, { params: { id }, body: { code } });
    stage.outside.mailbox.loseNextAnswer = true;
    await b.call(sendClaimCode, { params: { id } });
    await stage.settle();
    expect(stage.problems.splice(0)).toHaveLength(1);
    const arrived = await codeIn();
    await stage.given.clock({ minutes: 2 });
    const letters = (await stage.given.mails({ to: SHOP_MAIL })).filter((m) => m.template === "claim_code");
    expect(letters).toHaveLength(1);
    // The next press has other numbers, so these end.
    stage.outside.phone.loseNextAnswer = true;
    await b.call(callForClaim, { params: { id }, body: {} });
    await stage.settle();
    expect(stage.problems.splice(0)).toHaveLength(1);
    await stage.given.clock({ minutes: 2 });
    const calls = await stage.given.calls();
    expect(calls).toHaveLength(2);
    expect(new Set(calls.map((c) => c.code)).size).toBe(1);
    expect(calls[0]?.code).toMatch(/^\d{6}$/);
    expect(calls[0]?.code).not.toBe(arrived);
    expect((await type(arrived)).code).toBe("code_wrong");
    expect((await type(calls[1]?.code ?? "")).status).toBe(200);
    expect((await b.call(getWork, { params })).role).toBe("owner");
  });

  it("the numbers of a letter that was written twice open the page", async () => {
    const b = await ben();
    const id = await start(b);
    stage.outside.mailbox.loseNextAnswer = true;
    await b.call(sendClaimCode, { params: { id } });
    await stage.settle();
    expect(stage.problems.splice(0)).toHaveLength(1);
    await stage.given.clock({ minutes: 2 });
    await b.call(typeClaimCode, { params: { id }, body: { code: await codeIn() } });
    expect((await b.call(getWork, { params })).role).toBe("owner");
  });

  it("our word on their website", async () => {
    const b = await ben();
    const id = await start(b);
    const { mine } = await b.call(getClaim, claimOf);
    expect(mine?.word).toMatch(/^eightblocks-\d{4}$/);
    const look = () => b.ask(lookForWord, { params: { id } });
    expect((await look()).details).toEqual({ why: "no_answer" });
    await stage.given.website({ host: "halsted-street.example", words: "Fresh coffee since 2011" });
    expect((await look()).details).toEqual({ why: "not_there" });
    await stage.given.website({
      host: "halsted-street.example",
      words: `Fresh coffee ${mine?.word.toUpperCase()}`,
    });
    expect((await look()).body).toEqual({ id, step: "yours", shop: listing });
  });

  it("the license: one of us compares it, and says why not", async () => {
    const b = await ben();
    const id = await start(b);
    const paper = await upload(b, pathOf(sendClaimPaper, {}));
    const license = { method: "license", number: "2901177", upload: paper } as const;
    expect((await b.call(claimForPerson, { params: { id }, body: license })).step).toBe("person_checks");
    expect((await b.call(getClaim, claimOf)).mine).toMatchObject({ checkedBy: "2027-04-16T23:00:00.000Z" });
    // Only the person who sent a file can use it.
    const eve = await as("eve@example.com");
    const hers = (await eve.call(startClaim, { body: { listing, name: "Eve", says: "owner" } })).id;
    expect((await eve.ask(claimForPerson, { params: { id: hers }, body: license })).code).toBe("not_found");

    await stage.given
      .claim({ listing, yes: false, note: "The name on the license is another one." })
      .catch(() => null);
    const answer = [await b.call(getClaim, claimOf), await eve.call(getClaim, claimOf)].map(
      (c) => c.mine?.step,
    );
    expect(answer.filter((s) => s === "refused")).toHaveLength(1);
    expect((await stage.given.alarms())[0]).toMatchObject({
      loud: false,
      text: expect.stringContaining("one working day"),
    });
  });

  it("from the page to the first day: what is missing, our look, and the clock opens it", async () => {
    await stage
      .browser()
      .call(joinWaitlist, { body: { about: "listing_opens", listing, email: "nora@example.com" } });
    const b = await claimed();
    const first = await b.call(getSetup, { params });
    expect(first.missing).toEqual([
      "license",
      "tax_account",
      "agreement",
      "coffee",
      "pickup_or_shipping",
      "our_look",
    ]);
    expect(first).toMatchObject({ asked: 1, opening: null, agreement: null });
    expect(first.daysToChoose[0]).toBe("2027-04-17");
    expect(first.daysToChoose).not.toContain("2027-04-18");
    const early = await b.ask(askToOpen, { params, body: { on: "2027-04-19" } });
    expect(early.details).toMatchObject({
      why: "missing",
      missing: expect.arrayContaining(["agreement", "coffee"]),
    });

    const ready = await prepared();
    const now = await ready.call(getSetup, { params });
    // The paper is with us, so only our own two things are left.
    expect(now.missing).toEqual(["license", "our_look"]);
    expect(now.papers).toMatchObject([{ kind: "retail_food", number: "2901177", state: { is: "waits" } }]);
    expect(now.papers[0]?.url).toContain("signed");
    expect(now.coffees).toEqual({ onSale: 1, drafts: 0 });
    expect(now.agreement).toEqual({ signedOn: "2027-04-15", by: "Ben Cole" });

    expect(await ready.call(askToOpen, { params, body: { on: "2027-04-19" } })).toEqual({
      opensAt: "2027-04-19T13:00:00.000Z",
    });
    expect((await ready.call(getSetup, { params })).opening).toMatchObject({
      on: "2027-04-19",
      answer: null,
    });
    await stage.given.paper({ shop: listing });
    await stage.given.opening({ shop: listing });
    expect(await stage.mailsTo("ben@halsted-street.example")).toContain("opening_is_set");
    expect((await ready.call(getSetup, { params })).missing).toEqual([]);

    await stage.given.clock({ to: "2027-04-19T12:55:00Z" });
    expect((await ready.call(getWork, { params })).state.is).toBe("setting_up");
    await stage.given.clock({ to: "2027-04-19T13:06:00Z" });
    expect(await ready.call(getWork, { params })).toMatchObject({ state: { is: "open" } });
    const page = await stage.browser().call(getRoaster, { params, query: {} });
    expect(page.kind).toBe("shop");
    expect(page.plan[0]).toMatchObject({ on: "2027-04-20" });
    expect(await stage.mailsTo("ben@halsted-street.example")).toContain("shop_is_open");
    expect(await stage.mailsTo("nora@example.com")).toEqual(["tell_me_when", "tell_who_asked"]);
    const { rows } = await sql<{ code: string; days: number }>`
      select p.code, (a.ends_at::date - a.starts_at::date) as days from roastery_fee_assignment a
      join fee_plan p on p.id = a.fee_plan_id join roastery r on r.id = a.roastery_id
      where r.slug = ${listing}`.execute(stage.world.db);
    // The fees that stood on the page when Ben signed.
    expect(rows).toHaveLength(1);
    expect(rows[0]?.code).toBe("partner");
    expect(rows[0]?.days).toBeGreaterThan(170);
  }, 60_000);

  it("something is still missing on the morning: it stays closed, and we say what", async () => {
    const b = await prepared();
    await b.call(askToOpen, { params, body: { on: "2027-04-19" } });
    await stage.given.paper({ shop: listing, yes: false, note: "This is the license of another address." });
    expect(await stage.mailsTo("ben@halsted-street.example")).toContain("license_refused");
    const right = await upload(b, pathOf(sendShopPaper, { params }));
    await b.call(sendLicense, {
      params,
      body: { kind: "retail_food", number: "2901177", upload: right, until: "2028-01-15" },
    });
    await stage.given.paper({ shop: listing });
    await stage.given.opening({ shop: listing });
    // We looked again: it ends before the day that they chose.
    await stage.given.license({ shop: listing, until: "2027-04-17" });
    await stage.given.clock({ to: "2027-04-19T13:06:00Z" });
    expect((await b.call(getWork, { params })).state.is).toBe("setting_up");
    const [mail] = await stage.given.mails({ to: "ben@halsted-street.example" });
    expect(mail?.template).toBe("not_open_yet");
    expect(mail?.text).toContain("license");
    expect((await b.call(getSetup, { params })).opening).toMatchObject({ answer: "change" });

    // We looked, and something has to change first. Then they ask once more.
    const again = await upload(b, pathOf(sendShopPaper, { params }));
    await b.call(sendLicense, {
      params,
      body: { kind: "retail_food", number: "2901178", upload: again, until: null },
    });
    await b.call(askToOpen, { params, body: { on: "2027-04-22" } });
    await stage.given.opening({
      shop: listing,
      yes: false,
      change: "The photo of the Kenya shows another bag.",
    });
    const [note] = await stage.given.mails({ to: "ben@halsted-street.example" });
    expect(note?.text).toContain("shows another bag");
  }, 60_000);

  it("only an owner signs, and only what stands there now", async () => {
    const b = await claimed();
    const a = await b.call(getAgreement, { params });
    expect(a.offer).toMatchObject({ plan: "partner", ownBps: 0, months: 6, partnerPlaces: 10 });
    expect(a.offer.firstBps).toBeLessThan(a.offer.laterFirstBps ?? 0);
    const sign = (body: object) =>
      b.ask(signAgreement, {
        params,
        body: {
          version: a.version,
          plan: a.offer.plan,
          name: "Ben Cole",
          title: "Owner",
          agrees: true,
          ...body,
        },
      });
    expect((await sign({ version: "2020-01-01" })).code).toBe("changed_meanwhile");
    expect((await sign({ plan: "standard" })).code).toBe("changed_meanwhile");
    expect((await sign({ agrees: false })).status).toBe(400);
    expect((await sign({})).status).toBe(200);
    expect((await b.call(getWork, { params })).state.is).toBe("setting_up");
    const mia = await as("mia@bluedoorroasters.example");
    expect(
      (
        await mia.ask(signAgreement, {
          ...door,
          body: { version: a.version, plan: "partner", name: "Mia", title: "Manager", agrees: true },
        })
      ).status,
    ).toBe(403);
  });

  it("a new agreement: from its first day on no new orders until the owner has signed", async () => {
    const ana = await as(ANA);
    await stage.given.agreement({
      version: "2027-06",
      startsOn: "2027-06-01",
      changes: ["We pay on Thursdays."],
    });
    await stage.given.clock({ to: "2027-05-31T15:00:00Z" });
    expect((await ana.call(getWork, door)).state.is).toBe("open");
    await stage.given.clock({ to: "2027-06-01T15:00:00Z" });
    expect(await ana.call(getWork, door)).toMatchObject({
      state: { is: "held", because: "agreement_missing" },
    });
    expect(await stage.mailsTo(ANA)).toContain("orders_held");
    const a = await ana.call(getAgreement, door);
    expect(a).toMatchObject({
      version: "2027-06",
      changes: ["We pay on Thursdays."],
      signed: { version: "2026-12-01" },
    });
    await ana.call(signAgreement, {
      ...door,
      body: { version: a.version, plan: a.offer.plan, name: "Ana Reyes", title: "Owner", agrees: true },
    });
    expect(await ana.call(getWork, door)).toMatchObject({ state: { is: "open" } });
  }, 60_000);

  it("a license runs out: two letters, then no new orders, and a new one opens the shop at once", async () => {
    await stage.world.run(sql`
      update roastery_license l set valid_until = '2027-05-20' from roastery r where r.id = l.roastery_id and r.slug = 'blue-door'`);
    const ana = await as(ANA);
    const count = async (what: string) => (await stage.mailsTo(ANA)).filter((t) => t === what).length;
    await stage.given.clock({ to: "2027-04-21T15:00:00Z" });
    expect(await count("license_ends")).toBe(1);
    await stage.given.clock({ to: "2027-05-14T15:00:00Z" });
    expect(await count("license_ends")).toBe(2);
    await stage.given.clock({ to: "2027-05-20T15:00:00Z" });
    expect((await ana.call(getWork, door)).state.is).toBe("open");
    await stage.given.clock({ to: "2027-05-21T15:00:00Z" });
    expect(await ana.call(getWork, door)).toMatchObject({
      state: { is: "held", because: "license_ran_out", licenseEnded: "2027-05-20" },
    });
    expect(await count("orders_held")).toBe(1);

    const paper = await upload(ana, pathOf(sendShopPaper, door));
    await ana.call(sendLicense, {
      ...door,
      body: { kind: "retail_food", number: "2894410", upload: paper, until: "2029-05-20" },
    });
    expect((await ana.call(getWork, door)).state.is).toBe("held");
    await stage.given.paper({ shop: "blue-door", until: "2029-05-20" });
    expect(await ana.call(getWork, door)).toMatchObject({ state: { is: "open" } });
  }, 60_000);

  it("once a year: is this still right? No answer to two letters stops new orders", async () => {
    const ana = await as(ANA);
    expect((await ana.call(getDetailsCheck, door)).open).toBeNull();
    // Monday, January 3, 2028.
    await stage.given.clock({ to: "2028-01-03T13:59:00Z" });
    expect(await stage.mailsTo(ANA)).not.toContain("still_right");
    await stage.given.clock({ to: "2028-01-03T15:01:00Z" });
    expect(await stage.mailsTo(ANA)).toContain("still_right");
    expect(await ana.call(getDetailsCheck, door)).toMatchObject({
      year: 2028,
      open: { answerBy: "2028-01-13" },
    });
    await stage.given.clock({ to: "2028-01-14T15:01:00Z" });
    expect((await stage.mailsTo(ANA)).filter((t) => t === "still_right")).toHaveLength(2);
    await stage.given.clock({ to: "2028-01-24T15:01:00Z" });
    expect((await ana.call(getWork, door)).state.is).toBe("open");
    await stage.given.clock({ to: "2028-01-25T15:01:00Z" });
    expect((await ana.call(getWork, door)).state).toMatchObject({ because: "details_unconfirmed" });
    await ana.call(answerDetails, door);
    expect((await ana.call(getWork, door)).state.is).toBe("open");
    expect(await ana.call(getDetailsCheck, door)).toMatchObject({
      open: null,
      answered: { on: "2028-01-25", by: "Ana Reyes" },
    });
    expect((await ana.ask(answerDetails, door)).code).toBe("too_late");
  }, 60_000);

  it("a shop leaves: 30 days, the last orders, the last money, and a page with public facts", async () => {
    const ana = await as(ANA);
    const before = await ana.call(getLeaving, door);
    expect(before).toMatchObject({ givenOn: null, lastOrderOn: "2027-05-15" });
    const body = { removePage: false, sendFiles: true, feedback: "We are moving to Milwaukee." };
    expect((await (await as("mia@bluedoorroasters.example")).ask(giveNotice, { ...door, body })).status).toBe(
      403,
    );
    await ana.call(giveNotice, { ...door, body });
    expect(await stage.mailsTo(ANA)).toContain("notice_given");
    expect((await ana.ask(giveNotice, { ...door, body })).details).toEqual({ why: "given" });
    await ana.call(takeNoticeBack, door);
    expect((await ana.call(getLeaving, door)).givenOn).toBeNull();

    expect(await ana.call(giveNotice, { ...door, body })).toEqual({ lastOrderOn: "2027-05-15" });
    const { number } = await stage.given.order({
      email: "dana@example.com",
      lines: [{ coffee: "blue-door/ethiopia-guji-hambela" }],
    });
    await stage.given.until({ number, status: "handed_over" });
    await stage.given.clock({ to: "2027-05-15T15:00:00Z" });
    const last = await stage.given.order({
      email: "lee@example.com",
      lines: [{ coffee: "blue-door/ethiopia-guji-hambela" }],
    });
    const lastOrderOn = "2027-05-15";
    expect(await ana.call(getWork, door)).toMatchObject({
      state: { is: "open" },
      leavesOn: lastOrderOn,
    });
    await stage.given.clock({ to: "2027-05-16T15:00:00Z" });
    expect(await ana.call(getWork, door)).toMatchObject({
      state: { is: "ending", lastOrderOn },
      leavesOn: null,
    });
    const { hours } = await ana.call(getPlace, door);
    const guji = { shop: "blue-door", coffee: "ethiopia-guji-hambela" };
    expect((await stage.browser().ask(getCoffee, { params: guji, query: {} })).status).toBe(200);
    expect((await ana.call(getLeaving, door)).isDone).toBe(false);
    await stage.given.until({ number: last.number, status: "handed_over" });
    await stage.given.clock({ to: "2027-05-28T15:00:00Z" });
    await stage.given.clock({ days: 1 });
    expect(stage.outside.payouts.sent.length).toBeGreaterThan(0);
    // The sales tax of May is the last thing we keep for them.
    await stage.given.clock({ to: "2027-06-09T15:00:00Z" });
    await stage.given.clock({ days: 1 });
    const goodbye = (await stage.given.mails({ to: ANA })).find((m) => m.template === "goodbye");
    // They asked for their files, and the page where they take them with them stays open to them.
    expect(goodbye?.html).toContain("/roaster/blue-door/review/sources");
    expect((await ana.call(getLeaving, door)).isDone).toBe(true);
    expect((await ana.call(getWork, door)).state.is).toBe("closed");
    const page = await stage.browser().call(getRoaster, { params: { shop: "blue-door" }, query: {} });
    expect(page).toMatchObject({ kind: "listing", street: expect.any(String) });
    // The hours that people know from it, and not those from before it joined.
    expect(page.week).toEqual(hours);
    expect((await stage.browser().ask(getCoffee, { params: guji, query: {} })).status).toBe(404);
    // What the shop made itself is gone: we show facts only.
    expect(page.photos).toEqual([]);
    expect(page.story).toBeNull();
  }, 60_000);

  describe("has left, and begins again", () => {
    const BEN = "ben@halsted-street.example";
    /** Halsted Street opens on April 19, and is closed on May 21. */
    const hasLeft = async (): Promise<Browser> => {
      await stage.given.almostOpen({ listing, email: BEN, name: "Ben Cole" });
      await stage.given.paper({ shop: listing });
      await stage.given.opening({ shop: listing });
      await stage.given.clock({ to: "2027-04-19T15:00:00Z" });
      const b = await ben();
      await b.call(giveNotice, { params, body: { removePage: false, sendFiles: false, feedback: null } });
      await stage.given.clock({ to: "2027-05-20T15:00:00Z" });
      await stage.given.clock({ days: 1 });
      expect((await b.call(getWork, { params })).state.is).toBe("closed");
      return b;
    };
    const signs = async (b: Browser) => {
      const a = await b.call(getAgreement, { params });
      await b.call(signAgreement, {
        params,
        body: { version: a.version, plan: a.offer.plan, name: "Ben Cole", title: "Owner", agrees: true },
      });
      return a.offer.plan;
    };

    it("opens on the day that they choose, and not with our yes of the first time", async () => {
      const b = await hasLeft();
      // Meanwhile the places for early partners are gone, and it had one.
      await stage.world.change("market", { slug: "chicago" }, { partner_places: 1 });
      const mike = await stage.us();
      const back = { what: "come_back" as const, because: "They want to come back" };
      await mike.call(doForShop, { params: { slug: listing }, body: back });
      expect(await signs(b)).toBe("standard");
      await stage.given.clock({ minutes: 11 });
      expect((await b.call(getWork, { params })).state.is).toBe("setting_up");
      await b.call(askToOpen, { params, body: { on: "2027-05-25" } });
      await mike.call(answerShopOpening, { params: { slug: listing }, body: { yes: true } });
      await stage.given.clock({ to: "2027-05-25T15:00:00Z" });
      expect((await b.call(getWork, { params })).state.is).toBe("open");
      expect((await stage.mailsTo(BEN)).filter((m) => m === "shop_is_open")).toHaveLength(2);
    }, 60_000);

    it.each([
      ["begins anew, with nothing of whoever had it before", false, "page_only"],
      ["stays closed if we had ended it", true, "closed"],
    ])(
      "with somebody who has bought it, and shows that with the license: it %s",
      async (_, byUs, is) => {
        const b = await hasLeft();
        if (byUs)
          await sql`update roastery_notice set by_us = true, because = 'Mold'`.execute(stage.world.db);
        const bank = { stripe_account_id: "acct_ben", payouts_enabled: true, bank_last4: "1111" };
        await stage.world.change("roastery", { slug: listing }, bank);
        const kim = { email: "kim@example.com", name: "Kim Real" };
        await stage.given.claims({ listing, ...kim, how: "license" });
        await stage.given.claim({ listing });
        await stage.given.clock({ days: 4 });
        const hers = await as(kim.email);
        expect((await hers.call(getWork, { params })).state.is).toBe(is);
        expect(await hers.call(getBank, { params })).toMatchObject({ ready: false, last4: null });
        expect((await hers.call(getAgreement, { params })).legalName).toBeNull();
        expect((await b.ask(getWork, { params })).status).toBe(404);
        expect(await stage.mailsTo(BEN)).toContain("handed_over_roastery");
      },
      60_000,
    );
  });

  it("a break does not end once the shop has left", async () => {
    const ana = await as(ANA);
    await ana.call(giveNotice, { ...door, body: { removePage: true, sendFiles: false, feedback: null } });
    await stage.given.clock({ to: "2027-05-14T15:00:00Z" });
    // Somebody has paid for the roast of the week after, so the shop is not done yet when the break would end.
    await stage.given.order({
      email: "lee@example.com",
      lines: [{ coffee: "blue-door/ethiopia-guji-hambela" }],
    });
    await ana.call(pauseShop, { ...door, body: { until: "2027-05-20", note: null } });
    const { id: roasteryId } = await ana.call(getWork, door);
    await stage
      .browser()
      .call(joinWaitlist, { body: { about: "roastery_back", roasteryId, email: "waits@example.com" } });
    await stage.given.clock({ to: "2027-05-16T15:00:00Z" });
    expect((await ana.ask(resumeShop, door)).details).toEqual({ why: "left" });
    await stage.given.clock({ to: "2027-05-20T15:00:00Z" });
    expect(await ana.call(getWork, door)).toMatchObject({ state: { is: "ending" } });
    // Nobody hears that it is back, and nobody asks the owner whether they forgot the break.
    expect(await stage.mailsTo("waits@example.com")).toEqual([]);
    expect((await stage.mailsTo(ANA)).filter((t) => t === "orders_paused")).toHaveLength(1);
  }, 60_000);

  it("whoever gets its coffee again and again hears that it has left, and an open invoice keeps the end open", async () => {
    const SAM = "sam@fullertonstudio.example";
    await stage.given.suppliers({ shops: ["blue-door"] });
    const { slug } = await stage.given.company({ email: SAM, name: "Fullerton Studio", at: ["blue-door"] });
    const account = await stage.given.accountOf({ company: slug });
    const lines = { "House Espresso": 1 };
    await stage.given.delivered({ account, on: "2027-04-09", lines });
    // Its next bag would come from a roast in the week after the shop has left.
    await stage.given.regular({ account, everyWeeks: 4, firstOn: "2027-05-27", lines });
    await stage.given.company({ email: "june@lakeshorebooks.example", name: "Lake Shore Books" });
    await stage.given.signedIn({ email: "dana@example.com", name: "Dana Kim" });
    const { number } = await stage.given.order({
      email: "dana@example.com",
      name: "Dana Kim",
      lines: [{ coffee: "blue-door/ethiopia-guji-hambela" }],
      everyWeeks: 4,
    });
    const ana = await as(ANA);
    await ana.call(giveNotice, { ...door, body: { removePage: false, sendFiles: true, feedback: null } });
    await stage.given.clock({ to: "2027-05-15T15:00:00Z" });
    expect(await stage.mailsTo(SAM)).not.toContain("business_account");
    expect(await stage.mailsTo("dana@example.com")).not.toContain("regular_stopped");

    await stage.given.clock({ to: "2027-05-16T15:00:00Z" });
    const last = async (to: string, template: string) =>
      (await stage.given.mails({ to })).find((m) => m.template === template);
    expect((await last("dana@example.com", "regular_stopped"))?.text).toContain("does not sell here anymore");
    expect((await last(SAM, "business_account"))?.subject).toBe("Your account at Blue Door is closed");
    const { rows: left } = await sql<{ what: string }>`
      select 'regular' as what from subscription where status <> 'stopped'
      union all select 'regular of a business' from wholesale_regular where status <> 'stopped'
      union all select 'account' from wholesale_account where status in ('asked', 'open')
      union all select 'order of a business' from wholesale_order where status in ('asked', 'placed')`.execute(
      stage.world.db,
    );
    expect(left).toEqual([]);

    const again = await ana.ask(closeBusinessAccount, {
      params: { shop: "blue-door", id: account },
      body: { to: "open" },
    });
    expect(again.details).toEqual({ why: "left" });

    // The coffee is in Dana's hands and paid. What is left is the invoice of April.
    await stage.given.until({ number, status: "handed_over" });
    for (const to of ["2027-06-10", "2027-06-17"]) await stage.given.clock({ to: `${to}T15:00:00Z` });
    expect((await ana.call(getLeaving, door)).isDone).toBe(false);
    const sam = await as(SAM);
    const { bills } = await sam.call(listBusinessBills, { params: { company: slug } });
    await sam.call(payBusinessBill, {
      params: { company: slug, number: bills[0]?.number ?? "" },
      body: { cardToken: "card_4242424242424242", totalCents: bills[0]?.totalCents ?? 0 },
    });
    await stage.given.clock({ to: "2027-06-18T15:00:00Z" });
    // Paid by Sam. Our part of it for the shop goes out with the payout of the week.
    expect((await ana.call(getLeaving, door)).isDone).toBe(false);
    for (const to of ["2027-06-23", "2027-06-24", "2027-07-15", "2027-07-16"])
      await stage.given.clock({ to: `${to}T15:00:00Z` });
    expect((await ana.call(getLeaving, door)).isDone).toBe(true);
    expect(await stage.mailsTo(ANA)).toContain("goodbye");
  }, 90_000);

  it("a roastery we do not know: one of us looks", async () => {
    await stage.browser().call(suggestRoastery, {
      body: {
        name: "Bucktown Beans",
        address: "1901 N Damen Ave, Chicago, IL 60647",
        web: "",
        personName: "Rosa Lind",
        email: "rosa@example.com",
      },
    });
    expect((await stage.given.alarms())[0]).toMatchObject({ loud: false });
    const found = await stage.browser().call(findRoastery, { query: { q: "bucktown" } });
    expect(found.found).toEqual([]);
  });
});
