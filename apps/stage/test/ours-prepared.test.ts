import { readFileSync } from "node:fs";
import {
  addCoffee,
  addOwnCustomers,
  answerShopOpening,
  chooseLinkName,
  decidePaper,
  findRoastery,
  forgetPreparedShop,
  getBank,
  getOurListing,
  getOurShop,
  getPageOfShop,
  getPreparedShop,
  getRoaster,
  getSetup,
  getShopMenu,
  getTypedShop,
  getWork,
  importFromStore,
  keepOnlyPage,
  listOurListings,
  listOurShops,
  listShopCoffees,
  lookAtPrepared,
  markPreparedLine,
  pathOf,
  prepareShop,
  refusePreparedShop,
  saveBusiness,
  savePageOfShop,
  savePreparedShop,
  sendPreparedShop,
  sendShopPaper,
  signAgreement,
  signAndOpen,
  startClaim,
  takePreparedShop,
  typeClaimCode,
} from "@eightblocks/contracts";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { adminUrl, type Browser, type StageForTest, startStage } from "./harness";

// We were at a roastery, type its shop in at the counter, and its owner looks through it and signs (Web 10.23, 5.56, 6.20).
// Today is Thursday, April 15, 2027.

const KEDZIE = "kedzie-roasting-works";
const KIM = "kim@kedzie-roasting.example";
const at = { params: { shop: KEDZIE } };
const ours = { params: { slug: KEDZIE } };

describe.skipIf(!adminUrl)("a shop that we type in", () => {
  let stage: StageForTest;
  beforeEach(async () => {
    stage = await startStage();
  });
  afterEach(async () => {
    expect(stage.problems).toEqual([]);
    await stage.close();
  });
  /** The link behind the button of the newest email. */
  const buttonFor = async (to: string): Promise<string> => {
    const mail = (await stage.given.mails({ to })).find((m) => m.template === "shop_is_prepared");
    return decodeURIComponent(/\/prepared\/([^\s?]+)/.exec(mail?.text ?? "")?.[1] ?? "");
  };
  /** The first press, by somebody without an account. */
  const enter = async (link: string): Promise<Browser> => {
    const b = stage.browser();
    const answer = await b.auth("/sign-in/button", { link });
    expect(answer.status).toBe(200);
    await b.call(takePreparedShop, { params: { link } });
    await stage.settle();
    return b;
  };
  const publicPage = async () => stage.browser().call(getRoaster, { ...at, query: {} });
  const agreementOf = (t: { agreement: { version: string }; fees: { plan: string } }) => ({
    version: t.agreement.version,
    plan: t.fees.plan,
    name: "Kim Park",
    title: "Owner",
    looked: true as const,
    agrees: true as const,
  });

  it("types on a copy, and nobody outside sees any of it", async () => {
    const before = await publicPage();
    const mike = await stage.us();
    const { slug } = await mike.call(prepareShop, { body: { listing: KEDZIE, visitedOn: "2027-04-14" } });
    expect(slug).toBe(KEDZIE);
    // A second press opens the same one.
    await mike.call(prepareShop, { body: { listing: KEDZIE, visitedOn: "2027-04-15" } });
    expect(await mike.call(getPreparedShop, ours)).toMatchObject({
      by: "Mike",
      visitedOn: "2027-04-14",
      sentOn: null,
      coffees: { onSale: 0, drafts: 0 },
      license: null,
    });

    // The pages of an owner work for us, also for Jamie, who was not there.
    const jamie = await stage.us("jamie");
    expect(await jamie.call(getWork, at)).toMatchObject({
      role: "manager",
      weType: true,
      state: { is: "setting_up" },
    });
    await jamie.call(savePageOfShop, {
      ...at,
      body: { name: "Kedzie Roasting", phone: "(773) 555-0161", story: "We roast on Mondays." },
    });
    await mike.call(addCoffee, {
      ...at,
      body: { name: "Colombia Huila", taste: "chocolate_nutty", cents: 2100, grams: 340, publish: false },
    });
    const { path, waits, name } = await mike.call(getPageOfShop, at);
    // What stands there is on no public address yet.
    expect([name, path, waits]).toEqual(["Kedzie Roasting", null, []]);
    // The menu on a phone: what stands in our list, and nothing of its day, its money or its customers.
    expect(await mike.call(getShopMenu, at)).toMatchObject({
      coffees: 0,
      day: null,
      payout: null,
      people: null,
      numbers: null,
    });
    // What it keeps on a bag is not for us, and the page does not ask.
    expect((await mike.call(listShopCoffees, at)).seesNumbers).toBe(false);

    expect(await publicPage()).toEqual(before);
    const { found } = await stage.browser().call(findRoastery, { query: { q: "roasting works" } });
    expect(found.map((r) => [r.slug, r.hasOwner])).toEqual([[KEDZIE, false]]);
    const list = await mike.call(listOurListings, { query: { q: "kedzie" } });
    expect(list.listings.map((l) => l.slug)).toEqual([KEDZIE]);
    expect((await mike.call(getOurListing, ours)).typed).toMatchObject({ slug: KEDZIE, openedOn: null });
    expect((await mike.call(listOurShops, { query: { show: "setting_up" } })).shops[0]).toMatchObject({
      slug: KEDZIE,
      state: { is: "prepared" },
    });
    // Another shop, a customer, and one of us without a passkey of today stay outside.
    const ana = await stage.team("ana");
    expect((await ana.ask(getWork, at)).status).toBe(404);
    expect((await (await stage.customer()).browser.ask(getSetup, at)).status).toBe(404);
    await stage.given.clock({ to: "2027-04-16T14:00:00Z" });
    expect((await mike.ask(getWork, at)).code).toBe("passkey_needed");
  });

  it("never lets us do what is an owner's own", async () => {
    await stage.given.typedIn({ listing: KEDZIE });
    const mike = await stage.us();
    const tried = [
      await mike.ask(signAgreement, {
        ...at,
        body: { version: "2027-01", plan: "partner", name: "Mike", title: "Owner", agrees: true },
      }),
      await mike.ask(getBank, at),
      await mike.ask(getTypedShop, at),
      await mike.ask(keepOnlyPage, at),
      await mike.ask(chooseLinkName, { ...at, body: { name: "kedzie" } }),
      await mike.ask(addOwnCustomers, { ...at, body: { text: "a@example.com" } }),
      await mike.ask(importFromStore, { ...at, body: { url: "https://kedzie-roasting.example" } }),
    ];
    expect(tried.map((a) => a.status)).toEqual(tried.map(() => 404));
  });

  it("goes to its owner with one button, and is public when the owner signs", async () => {
    const mike = await stage.us();
    await stage.given.typedIn({ listing: KEDZIE });
    await mike.call(savePreparedShop, {
      ...ours,
      body: { to: "kim@kedzie.example", personName: "Kim", message: "Hi Kim" },
    });
    expect(await mike.call(getPreparedShop, ours)).toMatchObject({ to: "kim@kedzie.example", sentOn: null });
    await mike.call(sendPreparedShop, {
      ...ours,
      body: { to: "kim@kedzie.example", personName: "Kim", message: "Thank you for the espresso." },
    });
    await stage.settle();
    const wrong = await buttonFor("kim@kedzie.example");
    // That was a typo. The button of the first email opens nothing anymore.
    await mike.call(sendPreparedShop, {
      ...ours,
      body: { to: KIM, personName: "Kim", message: "Thank you for the espresso." },
    });
    await stage.settle();
    expect((await stage.browser().ask(lookAtPrepared, { params: { link: wrong } })).status).toBe(404);
    const [mail] = await stage.given.mails({ to: KIM });
    expect(mail?.subject).toBe("Your page is ready to check, Kim");
    expect(mail?.text).toContain("Two coffees, two photos and Monday as your roast day.");
    expect(mail?.text).toContain("Thank you for the espresso.");
    expect(mail?.text).toContain("It works for 14 days. Mike");

    const link = await buttonFor(KIM);
    const seen = await stage.browser().call(lookAtPrepared, { params: { link } });
    expect(seen).toMatchObject({
      state: "open",
      hasAccount: false,
      by: "Mike",
      until: "2027-04-29",
      page: { photos: 2, story: true, phone: "(773) 555-0161" },
      coffees: { onSale: 2, drafts: 0 },
      license: { kind: "retail_food", number: "2907731", until: "2028-12-31" },
      taxAccountEnds: "1127",
      fees: { plan: "partner", own: 0, first: 2000, repeat: 1000, laterFirst: 2500, months: 6 },
      missing: [],
    });
    const before = await publicPage();
    const kim = await enter(link);
    // From here on it is closed for us, and the same button shows only whose it is.
    expect((await mike.ask(getWork, at)).status).toBe(404);
    expect(
      (await mike.ask(sendPreparedShop, { ...ours, body: { to: KIM, personName: "Kim", message: null } }))
        .code,
    ).toBe("too_late");
    expect(await stage.browser().call(lookAtPrepared, { params: { link } })).toEqual({
      state: "opened",
      slug: KEDZIE,
      name: "Kedzie Roasting Works",
      by: "Mike",
    });
    expect((await stage.browser().auth("/sign-in/button", { link })).status).toBe(400);
    expect(await stage.mailsTo(KIM)).not.toContain("welcome");

    expect(await kim.call(getWork, at)).toMatchObject({ role: "owner", weType: false });
    await kim.call(markPreparedLine, { params: { shop: KEDZIE, line: "page" } });
    await kim.call(savePageOfShop, { ...at, body: { story: "We roast on Mondays. Come and smell it." } });
    const typed = await kim.call(getTypedShop, at);
    expect([typed.checked, typed.isFinished]).toEqual([["page"], false]);
    expect(await publicPage()).toEqual(before);
    // Somebody else who asks for the page meets its owner now.
    expect((await stage.browser().call(findRoastery, { query: { q: "kedzie" } })).found[0]?.hasOwner).toBe(
      true,
    );

    const monday = typed.daysToOpen.find((d) => d.on === "2027-04-19");
    expect(monday?.cheaperUntil).toBe("2027-10-18");
    const body = { ...agreementOf(typed), on: "2027-04-19" };
    expect((await kim.ask(signAndOpen, { ...at, body: { ...body, plan: "standard" } })).code).toBe(
      "changed_meanwhile",
    );
    expect(await publicPage()).toEqual(before);
    await kim.call(signAndOpen, { ...at, body });
    await stage.settle();
    const now = await publicPage();
    expect(now.name).toBe("Kedzie Roasting Works");
    expect(now.photos).toHaveLength(2);
    expect((await kim.call(getTypedShop, at)).isFinished).toBe(true);
    // One page, not two, with everything that hung on it before.
    const { listings } = await mike.call(listOurListings, { query: { q: "kedzie" } });
    expect(listings.map((l) => [l.slug, l.needs])).toEqual([[KEDZIE, "theirs"]]);

    // We look once, and it opens on its day.
    const page = await mike.call(getOurShop, ours);
    expect(page).toMatchObject({
      state: { is: "setting_up" },
      opening: { on: "2027-04-19", by: "Kim", answer: null },
      agreement: { name: "Kim Park", title: "Owner" },
      missing: ["license"],
    });
    await mike.call(decidePaper, {
      params: { id: page.papers[0]?.id ?? "" },
      body: { yes: true, kind: "retail_food", until: "2028-12-31" },
    });
    await mike.call(answerShopOpening, { ...ours, body: { yes: true } });
    await stage.given.clock({ to: "2027-04-19T13:05:00Z" });
    await stage.settle();
    expect((await kim.call(getWork, at)).state.is).toBe("open");
    expect((await publicPage()).fromRoasts.length).toBeGreaterThan(0);
  });

  it("keeps only the page, without any order", async () => {
    await stage.given.typedIn({ listing: KEDZIE, to: KIM });
    const kim = await enter(await buttonFor(KIM));
    await kim.call(keepOnlyPage, at);
    await stage.settle();
    expect(await kim.call(getWork, at)).toMatchObject({ state: { is: "page_only" } });
    const page = await publicPage();
    expect(page.photos).toHaveLength(2);
    expect([page.ready, page.fromRoasts]).toEqual([[], []]);
    // Later they want orders after all, and everything is still there.
    expect((await kim.call(getSetup, at)).coffees).toEqual({ onSale: 2, drafts: 0 });
  });

  it("asks for a code from somebody who has an account, and from nobody else's inbox", async () => {
    await stage.given.signedIn({ email: KIM, name: "Kim Park" });
    await stage.given.typedIn({ listing: KEDZIE, to: KIM });
    const link = await buttonFor(KIM);
    expect(await stage.browser().call(lookAtPrepared, { params: { link } })).toMatchObject({
      hasAccount: true,
    });
    expect((await stage.browser().auth("/sign-in/button", { link })).code).toBe("HAS_ACCOUNT");
    const dana = await stage.customer();
    const other = await dana.browser.ask(takePreparedShop, { params: { link } });
    expect([other.code, other.details.why]).toEqual(["not_yours", "other_email"]);
    const { person } = await stage.given.signedIn({ email: KIM });
    const kim = await stage.browser().signIn(person);
    expect(await kim.call(takePreparedShop, { params: { link } })).toEqual({ slug: KEDZIE });
    // A second press, or the email once more.
    expect(await kim.call(takePreparedShop, { params: { link } })).toEqual({ slug: KEDZIE });
    await kim.call(saveBusiness, { ...at, body: { legalName: "Kedzie Roasting Works Inc" } });
  });

  it("is gone the same minute when they do not want it, and after fourteen days without an answer", async () => {
    const mike = await stage.us();
    const paper = await stage.world.db.selectFrom("roastery").select("id").execute();
    await stage.given.typedIn({ listing: KEDZIE, to: KIM });
    const files = stage.outside.files.all.size;
    await stage.given.clock({ minutes: 30 });
    await stage.browser().call(refusePreparedShop, { params: { link: await buttonFor(KIM) } });
    await stage.settle();
    expect(await stage.world.db.selectFrom("roastery").select("id").execute()).toHaveLength(paper.length);
    // Two photos in each of their sizes, and the license.
    expect(stage.outside.files.all.size).toBeLessThan(files);
    expect(
      (await stage.browser().ask(lookAtPrepared, { params: { link: await buttonFor(KIM) } })).status,
    ).toBe(404);
    const { contacts, typed } = await mike.call(getOurListing, ours);
    expect(typed).toBeNull();
    expect(contacts[0]?.note).toBe("They did not want the shop that we had typed in");

    await stage.given.typedIn({ listing: KEDZIE, to: "kim@another.example" });
    // The button stops at once, and in the next night everything is gone.
    await stage.given.clock({ to: "2027-04-29T14:00:00Z" });
    await stage.given.clock({ to: "2027-04-29T16:00:00Z" });
    const link = await buttonFor("kim@another.example");
    expect((await stage.browser().call(lookAtPrepared, { params: { link } })).state).toBe("ended");
    expect((await stage.browser().auth("/sign-in/button", { link })).status).toBe(400);
    await stage.given.clock({ to: "2027-04-30T15:00:00Z" });
    await stage.settle();
    expect((await stage.browser().ask(lookAtPrepared, { params: { link } })).status).toBe(404);
    expect((await publicPage()).slug).toBe(KEDZIE);
  });

  it("belongs to whoever proves in another way that the page is theirs", async () => {
    await stage.given.typedIn({ listing: KEDZIE });
    const { person } = await stage.given.signedIn({
      email: "hello@kedzie-roasting.example",
      name: "Kim Park",
    });
    const kim = await stage.browser().signIn(person);
    const claim = await kim.call(startClaim, { body: { listing: KEDZIE, name: "Kim Park", says: "owner" } });
    expect(claim).toMatchObject({ step: "yours", shop: KEDZIE });
    expect((await kim.call(getTypedShop, at)).coffees.onSale).toBe(2);
    // The next one who claims it is asked about by its owner.
    const { browser } = await stage.customer("Sam Okafor");
    const second = await browser.call(startClaim, {
      body: { listing: KEDZIE, name: "Sam", says: "works_there" },
    });
    expect(second.step).toBe("wait_for_owner");
    expect(
      (await browser.ask(typeClaimCode, { params: { id: second.id }, body: { code: "111111" } })).status,
    ).toBe(409);
  });

  it("goes away when we say so, and only while it is ours", async () => {
    const mike = await stage.us();
    await stage.given.typedIn({ listing: KEDZIE });
    await mike.send(
      pathOf(sendShopPaper, at),
      readFileSync(new URL("../../../assets/demo/counter.jpg", import.meta.url)),
      "image/jpeg",
    );
    await mike.call(forgetPreparedShop, { ...ours, body: { because: "They closed last week" } });
    await stage.settle();
    expect((await mike.ask(getPreparedShop, ours)).status).toBe(404);
    expect((await publicPage()).slug).toBe(KEDZIE);
    const again = await mike.ask(prepareShop, { body: { listing: "blue-door", visitedOn: "2027-04-14" } });
    expect([again.code, again.details.why]).toEqual(["too_late", "has_owner"]);
  });
});
