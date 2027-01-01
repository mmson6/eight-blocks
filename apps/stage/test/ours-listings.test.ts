import { readFileSync } from "node:fs";
import path from "node:path";
import {
  addOurListing,
  addOurPhoto,
  answerSuggestion,
  bringInListingFile,
  claimForPerson,
  decideOurClaim,
  decidePageChange,
  findRoastery,
  getListingActivity,
  getOurLead,
  getOurListing,
  getOurSuggestion,
  getRoaster,
  getWork,
  type ListingFactsRead,
  type ListingTyped,
  listingSeen,
  listOurListings,
  lookAtListingFile,
  noteContact,
  pathOf,
  putBackOurListing,
  removeOurListing,
  removeOurPhoto,
  reportListing,
  saveOurListing,
  savePageOfShop,
  savePlace,
  sendClaimPaper,
  startClaim,
  suggestRoastery,
} from "@eightblocks/contracts";
import { sql } from "kysely";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { adminUrl, type Browser, type StageForTest, startStage } from "./harness";

// The directory, for us (Web 10.9 to 10.12): what needs a look, one listing, a list from a file, and whom to call next.

const HALSTED = "halsted-street-coffee";
const PALMER = "palmer-street-coffee";
const ANA = "ana@bluedoorroasters.example";
const photo = readFileSync(path.resolve(import.meta.dirname, "../../../assets/demo/counter.jpg"));
const collected = readFileSync(
  path.resolve(import.meta.dirname, "../../../data/chicagoland_roasteries_2026-11-12.csv"),
);

/** Facts as one of us types them. */
const typed = (o: Partial<ListingTyped> = {}): ListingTyped => ({
  name: "Milk Money Roasters",
  street: "1919 W North Ave",
  town: "Chicago",
  postalCode: "60614",
  area: "",
  phone: "773.555.0190",
  website: "MilkMoney.example/",
  instagram: "https://www.instagram.com/milkmoney/",
  contactEmail: "Hello@milkmoney.example",
  hours: "Mon-Fri 7am-4pm; Sat, Sun 8:00 am to 2:00 pm",
  prices: { fromCents: 1800, untilCents: 2400 },
  freeShippingFromCents: 5000,
  sellsOnline: true,
  pickup: null,
  roastNote: "",
  sourceNote: "Their website, read Apr 15",
  ourNote: "",
  ...o,
});
/** What stands there, in the shape of the form. */
const again = (f: ListingFactsRead, o: Partial<ListingTyped> = {}): ListingTyped => ({
  ...typed(),
  name: f.name,
  street: f.street ?? "",
  town: f.town ?? "",
  postalCode: f.postalCode ?? "",
  area: f.area ?? "",
  phone: f.phone ?? "",
  website: f.website ?? "",
  instagram: f.instagram ?? "",
  contactEmail: f.contactEmail ?? "",
  hours: "",
  prices: f.prices,
  freeShippingFromCents: f.freeShippingFromCents,
  sellsOnline: f.sellsOnline,
  pickup: f.pickup,
  sourceNote: f.sourceNote ?? "",
  ...o,
});

describe.skipIf(!adminUrl)("our own pages, the directory", () => {
  let stage: StageForTest;
  beforeEach(async () => {
    stage = await startStage();
  });
  afterEach(async () => {
    expect(stage.problems).toEqual([]);
    await stage.close();
  });
  const log = async () =>
    (
      await stage.world.db.selectFrom("audit_log").select(["action", "target_id"]).orderBy("id").execute()
    ).map((l) => [l.action, l.target_id]);
  const as = async (email: string, name: string): Promise<Browser> => {
    const { person } = await stage.given.signedIn({ email, name });
    return stage.browser().signIn(person);
  };
  const publicPage = (shop: string) => stage.browser().ask(getRoaster, { params: { shop }, query: {} });
  const visitor = () => stage.browser();

  it("shows what needs one of us first, and only to us", async () => {
    await visitor().call(reportListing, {
      params: { listing: PALMER },
      body: { kind: "closed_for_good", body: "A bakery is in there now." },
    });
    await visitor().call(reportListing, {
      params: { listing: "wolf-point-roasters" },
      body: { kind: "remove_my_page", email: "owner@wolf-point.example" },
    });
    const jamie = await stage.us("jamie");
    const page = await jamie.call(listOurListings, { query: {} });
    expect(page.listings.slice(0, 2).map((l) => [l.slug, l.needs])).toEqual([
      ["wolf-point-roasters", "remove"],
      [PALMER, "wrong"],
    ]);
    expect(page.counts).toMatchObject({ all: 9, claims: 0, remove: 1, suggested: 0, down: 0 });
    expect(page.listings.find((l) => l.slug === "blue-door")).toMatchObject({ needs: "orders", photos: 2 });
    const removal = await jamie.call(listOurListings, { query: { show: "remove" } });
    expect(removal.listings.map((l) => l.slug)).toEqual(["wolf-point-roasters"]);
    const found = await jamie.call(listOurListings, { query: { q: "logan" } });
    expect(found.listings.map((l) => l.slug).sort()).toEqual(["blue-door", "boulevard-roasting", PALMER]);
    expect((await jamie.call(getOurListing, { params: { slug: PALMER } })).reports).toMatchObject([
      { kind: "closed_for_good", body: "A bakery is in there now." },
    ]);

    const dana = await stage.customer();
    expect((await dana.browser.ask(listOurListings, { query: {} })).status).toBe(404);
    expect((await visitor().ask(listOurListings, { query: {} })).status).toBe(404);
  });

  it("makes a page from what somebody missed, and writes to them when everybody can see it", async () => {
    await visitor().call(suggestRoastery, {
      body: {
        name: "Milk Money Roasters",
        address: "1919 W North Ave, Chicago, IL 60614",
        web: "milkmoney.example",
        personName: "Nora Park",
        email: "nora@milkmoney.example",
      },
    });
    const mike = await stage.us();
    const [waits] = (await mike.call(listOurListings, { query: { show: "suggested" } })).suggested;
    const suggestionId = waits?.id ?? "";
    expect(await mike.call(getOurSuggestion, { params: { id: suggestionId } })).toMatchObject({
      name: "Milk Money Roasters",
      street: "1919 W North Ave",
      town: "Chicago",
      postalCode: "60614",
      website: "milkmoney.example",
      person: "Nora Park",
      isOpen: true,
      same: [],
    });

    // What we cannot read is refused, with the name of the field.
    const no = async (o: Partial<ListingTyped>, isChecked = true) =>
      (await mike.ask(addOurListing, { body: { facts: typed(o), isChecked } })).details;
    expect(await no({ hours: "Mon-Fri when we feel like it" })).toMatchObject({ field: "hours" });
    expect(await no({ phone: "555" })).toEqual({ field: "phone" });
    expect(await no({ website: "their website" })).toEqual({ field: "website" });
    expect(await no({ prices: { fromCents: 2400, untilCents: 1800 } })).toEqual({ field: "prices" });
    expect(await no({ town: "", postalCode: "" })).toEqual({
      why: "missing",
      missing: ["town", "postalCode"],
    });

    // First as a draft: nobody else sees it, and Nora hears nothing yet.
    const { slug } = await mike.call(addOurListing, {
      body: { facts: typed({ website: "" }), isChecked: false, suggestionId },
    });
    expect(slug).toBe("milk-money-roasters");
    await stage.settle();
    expect(await stage.mailsTo("nora@milkmoney.example")).toEqual([]);
    expect((await publicPage(slug)).status).toBe(404);
    expect((await visitor().call(findRoastery, { query: { q: "milk money" } })).found).toEqual([]);
    const page = await mike.call(getOurListing, { params: { slug } });
    expect(page).toMatchObject({
      status: "draft",
      checked: null,
      toldBy: [{ person: "Nora Park" }],
      facts: {
        phone: "+17735550190",
        website: null,
        instagram: "milkmoney",
        contactEmail: "hello@milkmoney.example",
        area: "lincoln-park",
        region: "IL",
        prices: { fromCents: 1800, untilCents: 2400 },
      },
    });
    expect(page.facts.hours).toHaveLength(7);
    expect(page.facts.hours[0]).toEqual({ weekday: 1, opens: 420, closes: 960 });

    // Compared with their website: it is public, with the day, and Nora can claim it.
    stage.outside.geocoder.known.set("1919 W North Ave, Chicago, 60622", { lat: 41.91, lng: -87.676 });
    await mike.call(saveOurListing, {
      params: { slug },
      body: { facts: typed({ postalCode: "60622" }), isChecked: true },
    });
    await stage.settle();
    expect(await stage.mailsTo("nora@milkmoney.example")).toEqual(["suggestion_answered"]);
    expect((await publicPage(slug)).body).toMatchObject({
      kind: "listing",
      name: "Milk Money Roasters",
      website: "https://milkmoney.example",
    });
    expect(await mike.call(getOurListing, { params: { slug } })).toMatchObject({
      status: "public_info",
      checked: { on: "2027-04-15", by: "desk" },
      at: { lat: 41.91, lng: -87.676 },
    });

    // The same one again, and one that has another name.
    const twice = await mike.ask(addOurListing, {
      body: { facts: typed({ name: "Milk Money Coffee Co.", website: "" }), isChecked: true },
    });
    expect([twice.code, twice.details]).toEqual([
      "changed_meanwhile",
      { why: "known", slug, name: "Milk Money Roasters" },
    ]);
    const other = await mike.call(addOurListing, {
      body: { facts: typed({ town: "Evanston", postalCode: "60201" }), isChecked: true, evenIfKnown: true },
    });
    expect(other.slug).toBe("milk-money-roasters-evanston");
    expect(await log()).toEqual([
      ["listing_added", slug],
      ["listing_changed", slug],
      ["listing_added", other.slug],
    ]);
  });

  it("answers somebody whose roastery is there already, or does not belong here", async () => {
    const suggest = async (name: string, email: string) => {
      await visitor().call(suggestRoastery, {
        body: { name, address: "2200 N Halsted St, Chicago, IL 60614", personName: "Ben", email },
      });
      const mike = await stage.us();
      const all = (await mike.call(listOurListings, { query: { show: "suggested" } })).suggested;
      return all.at(-1)?.id ?? "";
    };
    const mike = await stage.us();
    const first = await suggest("Halsted St. Roastery", "ben@halsted-street.example");
    const { same } = await mike.call(getOurSuggestion, { params: { id: first } });
    expect(same.map((s) => s.slug)).toEqual([HALSTED]);
    await mike.call(answerSuggestion, { params: { id: first }, body: { is: HALSTED } });
    const second = await suggest("Kim roasts", "kim@example.com");
    await mike.call(answerSuggestion, {
      params: { id: second },
      body: { no: "You roast at home. We begin with licensed roasteries." },
    });
    const late = await mike.ask(answerSuggestion, { params: { id: second }, body: { is: HALSTED } });
    expect(late.code).toBe("changed_meanwhile");
    await stage.settle();
    const [yes] = await stage.given.mails({ to: "ben@halsted-street.example" });
    expect(yes?.text).toContain("/claim/halsted-street-coffee");
    const [no] = await stage.given.mails({ to: "kim@example.com" });
    expect(no?.text).toContain("You roast at home.");
    expect(await log()).toEqual([
      ["suggestion_yes", HALSTED],
      ["suggestion_no", "Kim roasts"],
    ]);
  });

  it("takes a page down when they ask for it, and nobody adds it again by mistake", async () => {
    await visitor().call(reportListing, {
      params: { listing: "wolf-point-roasters" },
      body: { kind: "remove_my_page", email: "Owner@wolf-point.example" },
    });
    const mike = await stage.us();
    const slug = "wolf-point-roasters";
    await mike.call(removeOurListing, {
      params: { slug },
      body: { because: "The owner asked for it.", tell: "owner@wolf-point.example" },
    });
    await stage.settle();
    expect(await stage.mailsTo("owner@wolf-point.example")).toEqual(["page_removed"]);
    expect((await publicPage(slug)).status).toBe(404);
    const page = await mike.call(getOurListing, { params: { slug } });
    expect(page).toMatchObject({
      status: "removed",
      reports: [],
      down: { by: "mike@eightblocks.example", because: "The owner asked for it." },
    });
    const list = await mike.call(listOurListings, { query: { show: "down" } });
    expect(list.listings).toMatchObject([{ slug, needs: "down", downOn: "2027-04-15" }]);
    expect(list.counts).toMatchObject({ all: 8, remove: 0, down: 1 });

    const add = await mike.ask(addOurListing, {
      body: { facts: typed({ name: "Wolf Point Coffee" }), isChecked: true },
    });
    expect(add.details).toMatchObject({ why: "taken_down", slug });
    const save = await mike.ask(saveOurListing, {
      params: { slug },
      body: { facts: again(page.facts), isChecked: true },
    });
    expect(save.details).toEqual({ why: "taken_down" });

    // They changed their mind. Somebody looks at the page first.
    await mike.call(putBackOurListing, {
      params: { slug },
      body: { because: "They called, and want it back." },
    });
    expect((await publicPage(slug)).status).toBe(404);
    expect((await mike.call(getOurListing, { params: { slug } })).status).toBe("draft");
    await mike.call(saveOurListing, {
      params: { slug },
      body: { facts: again(page.facts), isChecked: true },
    });
    expect((await publicPage(slug)).status).toBe(200);

    // A shop does not disappear with a click.
    const shop = await mike.ask(removeOurListing, {
      params: { slug: "blue-door" },
      body: { because: "Test" },
    });
    expect(shop.details).toEqual({ why: "has_owner" });
  });

  it("decides who has a page, and what a new shop may change in its first week", async () => {
    const ben = await as("ben@example.com", "Ben Cole");
    const { id } = await ben.call(startClaim, {
      body: { listing: HALSTED, name: "Ben Cole", says: "owner" },
    });
    const paper = await ben.send(pathOf(sendClaimPaper, { params: { id } }), photo, "image/jpeg");
    await ben.call(claimForPerson, {
      params: { id },
      body: { method: "license", number: "2901177", upload: (paper.json() as { id: string }).id },
    });
    const mike = await stage.us();
    expect((await mike.call(listOurListings, { query: { show: "claims" } })).listings).toMatchObject([
      { slug: HALSTED, needs: "claim" },
    ]);
    const { claims } = await mike.call(getOurListing, { params: { slug: HALSTED } });
    expect(claims).toMatchObject([
      {
        id,
        person: "Ben Cole",
        says: "owner",
        method: "license",
        isOurs: true,
        license: { number: "2901177" },
      },
    ]);
    // While somebody says that it is theirs, nobody takes it down.
    const down = await mike.ask(removeOurListing, { params: { slug: HALSTED }, body: { because: "Test" } });
    expect(down.details).toEqual({ why: "claim_waits" });
    await mike.call(decideOurClaim, { params: { id }, body: { yes: true } });
    const params = { shop: HALSTED };
    expect((await ben.call(getWork, { params })).role).toBe("owner");
    // From now on the owner says what stands there.
    const ours = await mike.ask(saveOurListing, {
      params: { slug: HALSTED },
      body: { facts: typed(), isChecked: true },
    });
    expect(ours.details).toEqual({ why: "has_owner" });

    await ben.call(savePageOfShop, { params, body: { name: "Halsted Street Roasters" } });
    await ben.call(savePlace, {
      params,
      body: { street: "2202 N Halsted St, Unit 1", town: "Chicago", postalCode: "60614" },
    });
    const { changes } = await mike.call(getOurListing, { params: { slug: HALSTED } });
    const change = (field: string) => changes.find((c) => c.field === field);
    expect(change("name")).toMatchObject({ after: "Halsted Street Roasters", isLive: false, by: "Ben Cole" });
    const decide = (field: string, body: { yes: boolean; answer?: string }) =>
      mike.ask(decidePageChange, { params: { id: change(field)?.id ?? "" }, body });
    expect((await decide("name", { yes: false })).details).toEqual({ field: "answer" });
    await decide("name", { yes: false, answer: "Your license says Halsted Street Coffee." });
    await decide("address", { yes: true });
    expect((await decide("address", { yes: true })).code).toBe("changed_meanwhile");
    await stage.settle();
    const after = await mike.call(getOurListing, { params: { slug: HALSTED } });
    expect(after.facts).toMatchObject({ name: "Halsted Street Coffee", street: "2202 N Halsted St, Unit 1" });
    expect(after.changes).toEqual([]);
    expect(await stage.mailsTo("ben@example.com")).toEqual([
      "page_is_yours",
      "change_answered",
      "change_answered",
    ]);
    expect((await log()).map(([what]) => what)).toEqual(["claim_yes", "change_no", "change_yes"]);
  });

  it("puts the old name back when a new one of an open shop is not right", async () => {
    const ana = await stage.team("ana");
    await ana.call(savePageOfShop, {
      params: { shop: "blue-door" },
      body: { name: "Best Coffee in Town", phone: "(773) 555-0111" },
    });
    const mike = await stage.us();
    const page = await mike.call(getOurListing, { params: { slug: "blue-door" } });
    expect(page.facts.name).toBe("Best Coffee in Town");
    expect(page.changes.map((c) => [c.field, c.isLive])).toEqual(
      expect.arrayContaining([
        ["name", true],
        ["phone", true],
      ]),
    );
    for (const c of page.changes) {
      await mike.call(decidePageChange, {
        params: { id: c.id },
        body: c.field === "name" ? { yes: false, answer: "A name, please, and no praise." } : { yes: true },
      });
    }
    await stage.settle();
    expect((await publicPage("blue-door")).body).toMatchObject({ name: "Blue Door Roasters" });
    expect((await ana.call(getWork, { params: { shop: "blue-door" } })).name).toBe("Blue Door Roasters");
    // One letter, about the no. The phone number stands there already.
    expect(await stage.mailsTo(ANA)).toEqual(["change_answered"]);
  });

  it("brings in our own list as drafts, once, and finds the points on the map", async () => {
    const mike = await stage.us();
    const send = async (spec: typeof lookAtListingFile | typeof bringInListingFile) =>
      (await mike.send(pathOf(spec, {}), collected, "application/x-sheet")).json() as {
        rows: { name: string; is: string; hasHours: boolean }[];
        added: number;
      };
    const { rows } = await send(lookAtListingFile);
    expect(rows).toHaveLength(123);
    expect(rows.every((r) => r.is === "new")).toBe(true);
    expect((await mike.call(listOurListings, { query: {} })).counts.all).toBe(9);

    const { added } = await send(bringInListingFile);
    expect(added).toBe(123);
    expect(await send(bringInListingFile)).toEqual({ added: 0 });
    expect((await send(lookAtListingFile)).rows.every((r) => r.is === "known")).toBe(true);
    await stage.settle();
    const page = await mike.call(listOurListings, { query: { show: "check" } });
    expect(page.counts).toMatchObject({ all: 132, check: 128 });
    expect(page.listings).toHaveLength(50);
    expect(page.more).toBe(true);
    expect(page.listings[0]).toMatchObject({ needs: "draft", checked: null });
    // Nobody sees one of them, and each leads to the next.
    const slug = page.listings[0]?.slug ?? "";
    expect((await publicPage(slug)).status).toBe(404);
    expect((await mike.call(getOurListing, { params: { slug } })).next).toBe(page.listings[1]?.slug);

    const pdf = await mike.send(
      pathOf(lookAtListingFile, {}),
      Buffer.from("%PDF-1.7"),
      "application/x-sheet",
    );
    expect((pdf.json() as { error: { details: unknown } }).error.details).toEqual({ why: "a_pdf" });
  });

  it("shows only pictures that we took or were given", async () => {
    const mike = await stage.us();
    const send = (query: { source: "own" | "permission"; note?: string }) =>
      mike.send(pathOf(addOurPhoto, { params: { slug: PALMER }, query }), photo, "image/jpeg");
    expect((await send({ source: "permission" })).statusCode).toBe(400);
    expect((await send({ source: "permission", note: "Leo wrote yes on Apr 14" })).statusCode).toBe(200);
    expect((await send({ source: "own" })).statusCode).toBe(200);
    const { photos } = await mike.call(getOurListing, { params: { slug: PALMER } });
    expect(photos.map((p) => [p.source, p.note])).toEqual([
      ["permission", "Leo wrote yes on Apr 14"],
      ["own", null],
    ]);
    await mike.call(removeOurPhoto, { params: { slug: PALMER, id: photos[0]?.id ?? "" } });
    expect((await mike.call(getOurListing, { params: { slug: PALMER } })).photos).toHaveLength(1);
    const twice = await mike.ask(removeOurPhoto, { params: { slug: PALMER, id: photos[0]?.id ?? "" } });
    expect(twice.status).toBe(404);
    const bad = await mike.send(
      pathOf(addOurPhoto, { params: { slug: PALMER }, query: { source: "own" } }),
      Buffer.from("not a picture"),
      "image/jpeg",
    );
    expect(bad.statusCode).toBe(400);
  });

  it("says whom to call next, and what we told them before", async () => {
    const slug = "kedzie-roasting-works";
    const seen = (listing: string, kind: "view" | "outbound_click" | "nearby_roastery_click", who: string) =>
      visitor().with({ "x-visitor-address": who }).call(listingSeen, { params: { listing }, body: { kind } });
    await stage.given.clock({ to: "2027-04-28T15:00:00Z" });
    for (const who of ["10.0.0.1", "10.0.0.2", "10.0.0.3"]) await seen(HALSTED, "view", who);
    for (const who of ["10.0.0.1", "10.0.0.2"]) await seen(slug, "view", who);
    await seen(slug, "outbound_click", "10.0.0.1");
    await seen(slug, "nearby_roastery_click", "10.0.0.2");
    await stage.world.run(
      sql`insert into waitlist (kind, listing_id, email, created_at)
          select 'listing_opens', id, 'ola@example.com', '2027-04-20T15:00:00Z' from listing where slug = ${slug}`,
    );
    const jamie = await stage.us("jamie");
    const { listings } = await jamie.call(getListingActivity, { query: {} });
    // Whoever is asked for stands before whoever is only looked at.
    expect(listings.slice(0, 2)).toMatchObject([
      { slug, viewed: 2, website: 1, nearby: 1, asked: 1, lastContact: null, saidNo: false },
      { slug: HALSTED, viewed: 3, website: 0, nearby: 0, asked: 0 },
    ]);
    expect(listings.map((l) => l.slug)).not.toContain("blue-door");

    await jamie.call(noteContact, {
      params: { slug },
      body: { how: "call", on: "2027-04-28", note: "“Later”, after the summer" },
    });
    expect(
      (await jamie.ask(noteContact, { params: { slug }, body: { how: "visit", on: "2027-05-28" } })).details,
    ).toEqual({ field: "on" });
    const last = { how: "call", on: "2027-04-28", note: "“Later”, after the summer" };
    expect((await jamie.call(getOurListing, { params: { slug } })).contacts).toMatchObject([
      { ...last, by: "jamie@eightblocks.example" },
    ]);

    await stage.given.clock({ to: "2027-05-01T13:05:00Z" });
    await stage.given.clock({ to: "2027-05-10T15:00:00Z" });
    const mike = await stage.us();
    expect(await mike.call(getOurLead, { params: { slug } })).toMatchObject({
      name: "Kedzie Roasting Works",
      email: "hello@kedzie-roasting.example",
      month: "2027-04-01",
      inMonth: { viewed: 2, website: 1, asked: 1 },
      last30: { viewed: 2, website: 1 },
      lastContact: last,
      saidNo: false,
      me: "Mike Son",
    });
    // They pressed "Stop these emails" under the monthly one.
    const [monthly] = await stage.given.mails({ to: "hello@kedzie-roasting.example" });
    await visitor().raw({ method: "POST", url: monthly?.stopUrl?.replace(/^https?:\/\/[^/]+/, "") ?? "" });
    expect((await mike.call(getOurLead, { params: { slug } })).saidNo).toBe(true);
    const all = await mike.call(getListingActivity, { query: { days: "all" } });
    expect(all.listings.find((l) => l.slug === slug)).toMatchObject({ saidNo: true, viewed: 2 });
  });
});
