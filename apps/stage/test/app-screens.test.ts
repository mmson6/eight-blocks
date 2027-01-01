import {
  answerLetter,
  follow,
  getOrder,
  getTalk,
  home,
  listFollowing,
  listLetters,
  listOrders,
  listRoasters,
  setHearAbout,
  wasItAllRight,
  writeAboutOrder,
} from "@eightblocks/contracts";
import { sql } from "kysely";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { adminUrl, type StageForTest, startStage } from "./harness";

// What the screens of the app ask for, and no page of the website. It is Thursday, April 15, 2027, 9:12 in Chicago.

const GUJI = "blue-door/ethiopia-guji-hambela";
const PINK = "cedar-and-sons/colombia-pink-bourbon";
const shop = "blue-door";

describe.skipIf(!adminUrl)("the screens of the app", () => {
  let stage: StageForTest;
  beforeEach(async () => {
    stage = await startStage();
  });
  afterEach(async () => {
    expect(stage.problems).toEqual([]);
    await stage.close();
  });

  it("choose for each roaster what reaches them (3.13)", async () => {
    const dana = await stage.customer();
    const lee = await stage.customer("Lee Park");
    for (const { browser } of [dana, lee]) await browser.call(follow, { params: { shop } });
    const about = async () => (await dana.browser.call(listFollowing, {})).shops[0]?.about;
    expect(await about()).toEqual({ roastDays: true, newCoffee: true });
    await dana.browser.call(setHearAbout, {
      params: { shop },
      body: { roastDays: false, newCoffee: true },
    });
    expect(await about()).toEqual({ roastDays: false, newCoffee: true });

    await stage.given.clock({ to: "2027-04-19T13:05:00Z" });
    expect(await stage.mailsTo(dana.email)).toEqual([]);
    expect(await stage.mailsTo(lee.email)).toEqual(["roast_day"]);
    // Whoever does not follow a roaster has nothing to set there.
    const other = { params: { shop: "cedar-and-sons" }, body: { roastDays: true, newCoffee: true } };
    expect((await dana.browser.ask(setHearAbout, other)).code).toBe("not_found");
    expect((await stage.browser().ask(setHearAbout, other)).code).toBe("sign_in");
  });

  it("show the order in the list as far as it is (5.1), and a roaster with the bag of the next roast (3.7)", async () => {
    const dana = await stage.customer();
    const { number } = await stage.given.order({ email: dana.email, lines: [{ coffee: GUJI }] });
    await stage.given.order({ email: dana.email, lines: [{ coffee: PINK }], ship: ["cedar-and-sons"] });
    const now = async () => (await dana.browser.call(listOrders, { query: {} })).now;
    const mine = async () => (await now()).find((o) => o.number === number);
    expect(await mine()).toMatchObject({ pickupFrom: "2027-04-21T15:00:00.000Z", holdUntil: null });
    expect((await now()).find((o) => o.get === "shipping")).toMatchObject({
      pickupFrom: null,
      holdUntil: null,
    });
    await stage.given.until({ number, status: "ready" });
    expect((await mine())?.holdUntil).toBe("2027-04-28");

    const { roasters } = await stage.browser().call(listRoasters, { query: { market: "chicago" } });
    const line = roasters.find((r) => r.slug === shop);
    expect(line?.look).toMatchObject({ color: expect.any(String), bag: expect.stringContaining("/files/") });
    // Nobody roasts for us there yet, so there is no bag to show.
    expect(roasters.find((r) => !r.open)?.look).toBeNull();
  });

  it("show what is new at the roasters somebody knows (2.6)", async () => {
    const dana = await stage.customer();
    const lee = await stage.customer("Lee Park");
    await dana.browser.call(follow, { params: { shop } });
    const news = async (o: typeof dana) =>
      (await o.browser.call(home, { query: { market: "chicago" } })).newFromTheirs.map((c) => c.slug);
    // Everything there has been on the menu for longer than a month.
    await sql`update product set published_at = '2027-01-02T12:00:00Z'`.execute(stage.world.db);
    expect(await news(dana)).toEqual([]);
    await sql`update product set published_at = '2027-04-10T12:00:00Z'
      where slug in ('ethiopia-guji-hambela', 'rwanda-nyamasheke', 'colombia-pink-bourbon')`.execute(
      stage.world.db,
    );
    // The Pink Bourbon is new, too, but at a shop that Dana does not know. Lee knows none.
    expect((await news(dana)).sort()).toEqual(["ethiopia-guji-hambela", "rwanda-nyamasheke"]);
    expect(await news(lee)).toEqual([]);
    await stage.given.order({ email: dana.email, lines: [{ coffee: GUJI }] });
    expect(await news(dana)).toEqual(["rwanda-nyamasheke"]);
  });

  it("end a conversation as soon as our answer helped (8.4)", async () => {
    const dana = await stage.customer();
    const { number } = await stage.given.order({ email: dana.email, lines: [{ coffee: GUJI }] });
    const say = (body: string) => dana.browser.call(writeAboutOrder, { params: { number }, body: { body } });
    const helped = (yes: boolean) => dana.browser.call(wasItAllRight, { params: { number }, body: { yes } });
    await say("Can I pick it up on Tuesday?");
    // Nobody has answered, so there is nothing to say about it.
    const early = await dana.browser.ask(wasItAllRight, { params: { number }, body: { yes: true } });
    expect(early.code).toBe("too_late");
    const mike = await stage.us();
    const answer = async (body: string) => {
      const { letters } = await mike.call(listLetters, { query: {} });
      await mike.call(answerLetter, {
        params: { id: letters[0]?.id ?? "" },
        body: { body, close: false },
      });
    };
    await answer("Blue Door is closed on Tuesdays.");
    await helped(false);
    const talk = () => dana.browser.call(getTalk, { params: { number } });
    expect(await talk()).toMatchObject({ status: "open", solvedAt: null });
    await answer("Yours is ready on Wednesday from 10:00 am.");
    await helped(true);
    expect(await talk()).toMatchObject({ status: "closed", wasAllRight: true, solvedAt: expect.any(String) });
    expect((await dana.browser.call(getOrder, { params: { number } })).state.is).toBe("in_a_roast");
  });
});
