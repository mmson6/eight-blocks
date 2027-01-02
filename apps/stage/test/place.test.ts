import {
  addDaysOff,
  addExtraRoast,
  addOwnCustomers,
  cancelOrder,
  chooseLinkName,
  decidePageChange,
  deleteDaysOff,
  getCoffee,
  getLinks,
  getMachine,
  getOurListing,
  getPageOfShop,
  getPlace,
  getRoast,
  getRoastDays,
  getRoaster,
  getShopOrder,
  listShopCoffees,
  lookAtDaysOff,
  lookAtMove,
  lookedUpTown,
  markRoasted,
  moveRoast,
  openShopLink,
  saveMachine,
  savePageOfShop,
  savePlace,
  saveRoastDay,
  stopRoastDay,
} from "@eightblocks/contracts";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { adminUrl, type Browser, type StageForTest, startStage } from "./harness";

// Days, hours, the page and the links of a shop (Web 8.6 to 8.10, 8.18, 8.19, 8.25), over HTTP and on a real database.
// Today is Thursday, April 15, 2027. Blue Door roasts on Tuesday and Thursday and is open from Wednesday to Sunday.

const GUJI = "blue-door/ethiopia-guji-hambela";
const RWANDA = "blue-door/rwanda-nyamasheke";
const shop = "blue-door";
const params = { shop };
const at = (hours: number, minutes = 0) => hours * 60 + minutes;

describe.skipIf(!adminUrl)("days, place and page of a shop", () => {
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
  const buy = (name: string, coffee = GUJI, more: Record<string, unknown> = {}) =>
    stage.given.order({
      email: `${name.split(" ")[0]?.toLowerCase()}@example.com`,
      name,
      lines: [{ coffee }],
      ...more,
    });
  /** Days on which customers can order this coffee. */
  const daysFor = async (slug: string): Promise<string[]> => {
    const page = await stage.browser().call(getRoaster, { params: { shop }, query: {} });
    return page.plan.filter((p) => p.coffees.some((c) => c.slug === slug)).map((p) => p.on);
  };
  const tuesday = {
    weekday: 2,
    closesDaysBefore: 1,
    closesAt: at(18),
    pickupDaysAfter: 1,
    pickupAt: at(10),
    boxesDaysAfter: 1,
    maxBags: 30,
  };

  it("changes a day for the roasts that nobody ordered from, and only for those", async () => {
    await buy("Dana Kim");
    const ana = await team("ana");
    const { days } = await ana.call(getRoastDays, { params });
    const [tue] = days;
    const coffees = tue?.coffees.map((c) => c.id) ?? [];
    const save = (body: object) => ana.call(saveRoastDay, { params, body: body as never });
    expect(await save({ ...tuesday, id: tue?.id, closesAt: at(12), coffees })).toMatchObject({ offPage: [] });
    const roast = (on: string) => ana.call(getRoast, { params: { shop, on } });
    expect((await roast("2027-04-20")).orderBy).toBe("2027-04-19T23:00:00.000Z");
    expect((await roast("2027-04-27")).orderBy).toBe("2027-04-26T17:00:00.000Z");

    // A new day, every other week, from the next one on.
    const { id } = await save({
      ...tuesday,
      weekday: 6,
      everyWeeks: 2,
      pickupDaysAfter: 0,
      pickupAt: at(13),
      boxesDaysAfter: 2,
      coffees: coffees.slice(0, 1),
    });
    const roasts = async () =>
      (
        await stage.world.db
          .selectFrom("roast as x")
          .innerJoin("roastery as r", "r.id", "x.roastery_id")
          .select("x.roast_on")
          .where("r.slug", "=", shop)
          .where("x.status", "=", "open")
          .execute()
      ).map((r) => String(r.roast_on));
    expect(await roasts()).toEqual(expect.arrayContaining(["2027-04-17", "2027-05-01"]));
    expect(await roasts()).not.toContain("2027-04-24");
    expect(await daysFor("ethiopia-guji-hambela")).toContain("2027-04-17");
    const twice = await ana.ask(saveRoastDay, { params, body: { ...tuesday, weekday: 6, coffees } });
    expect(twice.details).toMatchObject({ field: "weekday", why: "there_already" });

    // Nobody ordered for Saturday yet, so it can go. Tuesday cannot, before its orders have moved.
    expect(await ana.call(stopRoastDay, { params: { shop, id } })).toEqual({ offPage: [] });
    expect(await roasts()).not.toContain("2027-05-01");
    const no = await ana.ask(stopRoastDay, { params: { shop, id: tue?.id ?? "" } });
    expect(no).toMatchObject({
      code: "too_late",
      details: { why: "has_orders", on: "2027-04-20", orders: 1 },
    });
  });

  it("takes coffees off the page that lost their last day, and says which", async () => {
    const ana = await team("ana");
    const { days } = await ana.call(getRoastDays, { params });
    const thursday = days.find((d) => d.weekday === 4);
    const { offPage } = await ana.call(stopRoastDay, { params: { shop, id: thursday?.id ?? "" } });
    expect(offPage).toEqual(["House Espresso", "Brazil Cerrado"]);
    const { coffees } = await ana.call(listShopCoffees, { params });
    expect(coffees.filter((c) => c.state.is === "draft").map((c) => c.missing)).toEqual([
      ["roast_day"],
      ["roast_day"],
    ]);
  });

  it("adds one roast on a day of its own", async () => {
    const ana = await team("ana");
    const { coffees } = await ana.call(getRoastDays, { params });
    const rwanda = coffees.find((c) => c.name.includes("Rwanda"))?.id ?? "";
    const extra = {
      on: "2027-04-23",
      closesDaysBefore: 1,
      closesAt: at(12),
      pickupDaysAfter: 1,
      pickupAt: at(9),
      maxBags: 12,
      coffees: [rwanda],
    };
    await ana.call(addExtraRoast, { params, body: extra });
    expect((await ana.call(getRoastDays, { params })).extras).toMatchObject([{ on: "2027-04-23", bags: 0 }]);
    expect(await daysFor("rwanda-nyamasheke")).toContain("2027-04-23");
    expect(await daysFor("ethiopia-guji-hambela")).not.toContain("2027-04-23");
    expect((await ana.ask(addExtraRoast, { params, body: extra })).details).toMatchObject({
      why: "there_already",
    });
    expect(
      (await ana.ask(addExtraRoast, { params, body: { ...extra, on: "2027-04-14" } })).details,
    ).toMatchObject({ why: "is_over" });
    // A change of the usual days leaves it alone.
    const [tue] = (await ana.call(getRoastDays, { params })).days;
    await ana.call(saveRoastDay, {
      params,
      body: { ...tuesday, id: tue?.id, coffees: tue?.coffees.map((c) => c.id) ?? [] } as never,
    });
    expect((await ana.call(getRoastDays, { params })).extras).toHaveLength(1);
  });

  it("looks at a move before it happens, and the move keeps its word", async () => {
    await buy("Dana Kim");
    await buy("Lee Park", RWANDA, { ship: [shop] });
    const ana = await team("ana");
    const { id } = await ana.call(getRoast, { params: { shop, on: "2027-04-20" } });
    const look = await ana.call(lookAtMove, { params: { shop, id }, query: {} });
    expect(look).toMatchObject({ from: "2027-04-20", orders: 2, bags: 2, boxes: 1, movedBefore: 0 });
    // First the roast that comes anyway.
    expect(look.to).toMatchObject({ on: "2027-04-22", joins: true, boxesLater: 2 });
    expect(look.days).toContain("2027-04-21");

    // On a Saturday it would be ready on Sunday. On a Sunday, only on Wednesday: the shop is closed before.
    const sunday = await ana.call(lookAtMove, { params: { shop, id }, query: { on: "2027-04-25" } });
    expect(sunday.to).toMatchObject({
      on: "2027-04-25",
      joins: false,
      pickupFrom: "2027-04-28T15:00:00.000Z",
    });
    await ana.call(moveRoast, {
      params: { shop, id },
      body: { on: "2027-04-25", reason: "repair", note: "The motor is on its way." },
    });
    expect((await ana.call(getRoast, { params: { shop, on: "2027-04-25" } })).pickupFrom).toBe(
      "2027-04-28T15:00:00.000Z",
    );
    const again = await ana.call(lookAtMove, { params: { shop, id }, query: {} });
    expect(again.movedBefore).toBe(2);
  });

  it("closes for some days: an empty roast goes, a full one is moved first, and a bag waits longer", async () => {
    const waits = await buy("Dana Kim", "blue-door/honduras-marcala");
    await stage.given.until({ number: waits.number, status: "ready" });
    await stage.settle();
    const ana = await team("ana");
    const before = await ana.call(getShopOrder, { params: { shop, number: waits.number } });
    await stage.given.clock({ minutes: 30 });
    await buy("Lee Park");

    const from = "2027-04-20";
    const until = "2027-04-22";
    const look = await ana.call(lookAtDaysOff, { params, query: { from, until } });
    expect(look.roasts).toMatchObject([
      { on: "2027-04-20", orders: 1 },
      { on: "2027-04-22", orders: 0 },
    ]);
    expect(look).toMatchObject({ waiting: 1, next: "2027-04-27" });
    const no = await ana.ask(addDaysOff, { params, body: { from, until } });
    expect(no).toMatchObject({ code: "too_late", details: { why: "has_orders", roasts: ["2027-04-20"] } });

    const { id } = await ana.call(getRoast, { params: { shop, on: "2027-04-20" } });
    await ana.call(moveRoast, { params: { shop, id }, body: { on: "2027-04-27", reason: "illness" } });
    const off = await ana.call(addDaysOff, { params, body: { from, until, reason: "Spring cleaning" } });
    expect(await ana.call(getRoastDays, { params })).toMatchObject({
      daysOff: [
        { id: off.id, from, until, reason: "Spring cleaning", skipped: ["2027-04-20", "2027-04-22"] },
      ],
    });
    const page = await stage.browser().call(getRoaster, { params: { shop }, query: {} });
    expect(page.closedDays).toMatchObject([{ from, until }]);
    expect(await daysFor("house-espresso")).toEqual(expect.not.arrayContaining(["2027-04-22"]));
    const after = await ana.call(getShopOrder, { params: { shop, number: waits.number } });
    expect(before.holdUntil).toBe("2027-04-22");
    expect(after.holdUntil).toBe("2027-04-25");
    await stage.settle();
    expect(await stage.mailsTo("dana@example.com")).toEqual(["receipt", "ready", "ready"]);

    // Open after all: the roasts come back.
    await ana.call(deleteDaysOff, { params: { shop, id: off.id } });
    expect(await daysFor("house-espresso")).toContain("2027-04-22");
    expect((await ana.ask(deleteDaysOff, { params: { shop, id: off.id } })).status).toBe(404);
  });

  it("somebody cancels, and then the hours change: the roast is still there", async () => {
    const dana = await stage.customer();
    const { number } = await stage.given.order({ email: dana.email, lines: [{ coffee: GUJI }] });
    await dana.browser.call(cancelOrder, { params: { number } });
    expect(await daysFor("ethiopia-guji-hambela")).toContain("2027-04-20");
    const ana = await team("ana");
    const place = await ana.call(getPlace, { params });
    await ana.call(savePlace, {
      params,
      body: { hours: place.hours, note: "Ring the bell.", freeFromCents: null },
    });
    expect(await daysFor("ethiopia-guji-hambela")).toContain("2027-04-20");
    // The same with a break that is taken back.
    const off = await ana.call(addDaysOff, {
      params,
      body: { from: "2027-04-19", until: "2027-04-21", reason: null },
    });
    expect(await daysFor("ethiopia-guji-hambela")).not.toContain("2027-04-20");
    await ana.call(deleteDaysOff, { params: { shop, id: off.id } });
    expect(await daysFor("ethiopia-guji-hambela")).toContain("2027-04-20");
  });

  it("a roast that has moved does not come back on its old day, and a day can take another one again", async () => {
    const ana = await team("ana");
    const idOn = async (on: string) => (await ana.call(getRoast, { params: { shop, on } })).id;
    const move = (id: string, on: string) =>
      ana.ask(moveRoast, { params: { shop, id }, body: { on, reason: "repair" } });
    const GUJI_ON = () => daysFor("ethiopia-guji-hambela");
    // The Tuesday in twelve days goes to the Wednesday after it. Nobody has ordered in it yet.
    const id = await idOn("2027-04-27");
    expect((await move(id, "2027-04-28")).status).toBe(200);
    expect(await GUJI_ON()).toEqual(expect.not.arrayContaining(["2027-04-27"]));
    expect(await GUJI_ON()).toContain("2027-04-28");
    // Every night the calendar is filled up, and new hours make empty roasts anew.
    await stage.given.clock({ days: 1 });
    const place = await ana.call(getPlace, { params });
    await ana.call(savePlace, {
      params,
      body: { hours: place.hours, note: "Ring twice.", freeFromCents: null },
    });
    expect(await GUJI_ON()).toEqual(expect.not.arrayContaining(["2027-04-27"]));
    expect(await GUJI_ON()).toContain("2027-04-28");
    // The part is there earlier: back to Tuesday, and from there to Thursday, where another one roasts.
    expect((await move(id, "2027-04-27")).status).toBe(200);
    expect(await GUJI_ON()).toContain("2027-04-27");
    expect(await GUJI_ON()).toEqual(expect.not.arrayContaining(["2027-04-28"]));
    expect((await move(id, "2027-04-28")).status).toBe(200);
    expect(await GUJI_ON()).toContain("2027-04-28");
  });

  it("a roast whose orders have closed stays, whatever changes on its day", async () => {
    const ana = await team("ana");
    // Thursday morning. Nobody has ordered from here, and the shop roasts for its own counter.
    await stage.given.clock({ to: "2027-04-22T14:00:00Z" });
    const now = () => ana.call(getRoast, { params: { shop, on: "2027-04-22" } });
    const { id } = await now();
    const place = await ana.call(getPlace, { params });
    await ana.call(savePlace, {
      params,
      body: { hours: place.hours, note: "Ring the bell.", freeFromCents: null },
    });
    expect(await now()).toMatchObject({ id, state: { is: "closed" } });
  });

  it("nothing can move into a roast that is done", async () => {
    await buy("Dana Kim");
    const ana = await team("ana");
    const { id } = await ana.call(getRoast, { params: { shop, on: "2027-04-22" } });
    await stage.given.clock({ to: "2027-04-20T16:00:00Z" });
    const today = await ana.call(getRoast, { params: { shop, on: "2027-04-20" } });
    await ana.call(markRoasted, { params: { shop, id: today.id }, body: { products: null } });
    const no = await ana.ask(moveRoast, {
      params: { shop, id },
      body: { on: "2027-04-20", reason: "repair" },
    });
    expect(no).toMatchObject({ status: 400, details: { field: "on", why: "roasted" } });
    const look = await ana.call(lookAtMove, { params: { shop, id }, query: {} });
    expect(look.days).not.toContain("2027-04-20");
  });

  it("new hours count at once, and pickup starts on a day on which somebody is there", async () => {
    const ana = await team("ana");
    const place = await ana.call(getPlace, { params });
    expect(place).toMatchObject({
      pickup: true,
      street: "2451 N Milwaukee Ave",
      town: "Chicago",
      region: "IL",
      proof: "name",
      ships: true,
      shipsTo: ["IL"],
      freeFromCents: 5000,
      addressWaits: null,
    });
    const save = (body: object) => ana.ask(savePlace, { params, body });
    const sat = { weekday: 6, opens: at(9), closes: at(14) };
    expect((await save({ hours: [sat], note: "Ring the bell.", freeFromCents: null })).body).toEqual({
      waits: false,
    });
    expect(await ana.call(getPlace, { params })).toMatchObject({
      hours: [sat],
      note: "Ring the bell.",
      freeFromCents: null,
    });
    const roast = await ana.call(getRoast, { params: { shop, on: "2027-04-27" } });
    expect(roast.pickupFrom).toBe("2027-05-01T15:00:00.000Z");

    const no = async (body: object) => (await save(body)).details;
    expect(await no({ hours: [{ ...sat, closes: at(9) }] })).toMatchObject({
      field: "hours",
      why: "closes_first",
    });
    expect(await no({ hours: [sat, { ...sat, opens: at(12), closes: at(16) }] })).toMatchObject({
      why: "overlap",
    });
    expect(await no({ hours: [] })).toMatchObject({ why: "none" });
    expect(await no({ pickup: false, ships: false })).toMatchObject({ why: "one_way_at_least" });
    // Only by mail works without hours.
    expect((await save({ pickup: false, hours: [] })).status).toBe(200);
  });

  it("a new address moves the point on the map, and waits for us in the first week", async () => {
    const ana = await team("ana");
    const { geocoder } = stage.outside;
    geocoder.known.set("1200 W 18th St, Chicago, IL 60608", { lat: 41.858, lng: -87.657 });
    const move = { street: "1200 W 18th St", town: "Chicago", postalCode: "60608" };
    expect(await ana.call(savePlace, { params, body: move })).toEqual({ waits: false });
    const seen = await stage.browser().call(getRoaster, { params: { shop }, query: {} });
    expect(seen).toMatchObject({
      street: "1200 W 18th St",
      at: { lat: 41.858, lng: -87.657 },
      area: { name: "Pilsen" },
    });
    // Unknown to the map service: the middle of the ZIP code stands for it.
    await ana.call(savePlace, { params, body: { street: "1 Nowhere Ln", postalCode: "60647" } });
    const there = await stage.browser().call(getRoaster, { params: { shop }, query: {} });
    expect(there.area).toMatchObject({ name: "Logan Square" });
    expect(there.at).not.toBeNull();

    // Nobody has looked up what this town takes, and until then a shop there would sell without sales tax.
    const away = { street: "1 Main St", town: "Peoria", postalCode: "61602" };
    const mike = await stage.us();
    const isLive = async () =>
      (await mike.call(getOurListing, { params: { slug: shop } })).changes.map((c) => c.isLive);
    // A wish does not hide the move that stands on the page and that nobody has checked, and a move ends the wish.
    expect(await ana.call(savePlace, { params, body: { ...move, town: "Chcago" } })).toEqual({ waits: true });
    expect(await isLive()).toEqual([true, false]);
    expect(await ana.call(savePlace, { params, body: move })).toEqual({ waits: false });
    expect(await isLive()).toEqual([true]);
    expect(await ana.call(savePlace, { params, body: away })).toEqual({ waits: true });
    const { changes } = await mike.call(getOurListing, { params: { slug: shop } });
    const yes = { params: { id: changes.find((c) => !c.isLive)?.id ?? "" }, body: { yes: true } };
    expect((await mike.ask(decidePageChange, yes)).details).toEqual({ why: "tax_rate" });
    const source = "https://tax.illinois.gov/rates";
    const rate = { region: "IL", town: "Peoria", groceries: 100, general: 900, from: "2027-04-15", source };
    await mike.call(lookedUpTown, { body: rate });
    await mike.call(decidePageChange, yes);
    expect(await ana.call(getPlace, { params })).toMatchObject({ town: "Peoria", addressWaits: null });

    await stage.world.change("roastery", { slug: shop }, { claimed_at: "2027-04-14T12:00:00Z" });
    expect(await ana.call(savePlace, { params, body: { ...move, note: "Second door." } })).toEqual({
      waits: true,
    });
    expect(await ana.call(getPlace, { params })).toMatchObject({
      street: "1 Main St",
      note: "Second door.",
      addressWaits: { after: "1200 W 18th St, Chicago, IL 60608", because: "first_week" },
    });
  });

  it("the page has their words and pictures, and a new name waits for us in the first week", async () => {
    const [ana, jamie] = [await team("ana"), await team("jamie")];
    const page = await jamie.call(getPageOfShop, { params });
    expect(page).toMatchObject({
      name: "Blue Door Roasters",
      path: "/chicago/roasters/blue-door",
      protected: false,
      waits: [],
    });
    expect(page.photos).toHaveLength(2);
    expect((await jamie.ask(savePageOfShop, { params, body: { story: "Hello" } })).code).toBe("not_yours");
    expect((await jamie.ask(getRoastDays, { params })).code).toBe("not_yours");
    await ana.call(savePageOfShop, {
      params,
      body: {
        story: "Two people, one drum.",
        phone: "(773) 555-0199",
        instagram: "https://www.instagram.com/bluedoorroasters/?hl=en",
        photos: [{ id: page.photos[1]?.id ?? "" }],
      },
    });
    const seen = await ana.call(getPageOfShop, { params });
    expect(seen).toMatchObject({
      story: "Two people, one drum.",
      phone: "(773) 555-0199",
      instagram: "bluedoorroasters",
    });
    expect(seen.photos.map((p) => p.id)).toEqual([page.photos[1]?.id]);

    await stage.world.change("roastery", { slug: shop }, { claimed_at: "2027-04-14T12:00:00Z" });
    const save = await ana.call(savePageOfShop, {
      params,
      body: { name: "Red Door Roasters", story: "New." },
    });
    expect(save).toEqual({ waits: true });
    expect(await ana.call(getPageOfShop, { params })).toMatchObject({
      name: "Blue Door Roasters",
      story: "New.",
      protected: true,
      waits: [{ field: "name", now: "Blue Door Roasters", after: "Red Door Roasters" }],
    });
    // Back to the old one: nothing waits anymore, and nothing changed for customers.
    await ana.call(savePageOfShop, { params, body: { name: "Green Door Roasters" } });
    expect((await ana.call(getPageOfShop, { params })).waits).toMatchObject([
      { after: "Green Door Roasters" },
    ]);
  });

  it("the short address is chosen once, and customers they had before are theirs", async () => {
    const ana = await team("ana");
    const text = ["name,email", "Dana Kim,dana@example.com", "Lee,LEE@example.com", "no address here"].join(
      "\n",
    );
    const added = await ana.call(addOwnCustomers, { params, body: { text } });
    // The first line only names the columns.
    expect(added).toEqual({ added: 2, known: 0, unreadable: 1 });
    expect(await ana.call(addOwnCustomers, { params, body: { text } })).toMatchObject({ added: 0, known: 2 });
    const { number } = await buy("Dana Kim");
    expect((await ana.call(getShopOrder, { params: { shop, number } })).money).toMatchObject({
      commissionCents: 0,
      commissionBps: 0,
    });
    const links = await ana.call(getLinks, { params });
    expect(links).toMatchObject({ linkName: "bluedoor", suggestion: null, orders: 1, ownCustomers: 2 });
    // It is printed, so it stays.
    expect(await ana.call(chooseLinkName, { params, body: { name: "other" } })).toEqual({
      linkName: "bluedoor",
    });

    const theo = await team("theo");
    const cedar = { shop: "cedar-and-sons" };
    await stage.world.change("roastery", { slug: "north-branch" }, { status: "offboarded" });
    const choose = async (name: string) =>
      (await theo.ask(chooseLinkName, { params: cedar, body: { name } })).body;
    expect(await choose("whatever")).toEqual({ linkName: "cedarsons" });

    // Whoever comes through it is a customer of the shop, and gets no $3.00 from us. So no page there names them.
    const lee = stage.browser();
    const coffee = "ethiopia-guji-hambela";
    const firstOrder = async () => [
      (await lee.call(getRoaster, { params, query: {} })).firstOrderCents,
      (await lee.call(getCoffee, { params: { shop, coffee }, query: {} })).firstOrderCents,
    ];
    expect(await firstOrder()).toEqual([300, 300]);
    await lee.call(openShopLink, { params: { name: "bluedoor" }, body: { how: "link" } });
    expect(await firstOrder()).toEqual([null, null]);
  });

  it("knows the roaster and what each coffee loses in it", async () => {
    const ana = await team("ana");
    expect(await ana.call(getMachine, { params })).toMatchObject({ largestLb: 24, smallestLb: 5 });
    await ana.call(saveMachine, {
      params,
      body: { name: "12 kilo drum", largestLb: 26, smallestLb: 8, anHour: 3, aDay: 10 },
    });
    await stage.given.costs();
    const m = await ana.call(getMachine, { params });
    expect(m).toMatchObject({ name: "12 kilo drum", largestLb: 26, smallestLb: 8, anHour: 3, aDay: 10 });
    expect(m.losses[0]).toMatchObject({ coffee: "Ethiopia Guji Hambela", lossBps: 1300, from: "weighed" });
    const no = await ana.ask(saveMachine, {
      params,
      body: { largestLb: 5, smallestLb: 8, anHour: 3, aDay: 10 },
    });
    expect(no.code).toBe("invalid_request");
  });
});
