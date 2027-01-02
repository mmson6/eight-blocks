import {
  answerBusinessAccount,
  changeBusinessAccount,
  getIncomeTax,
  getToday,
  holdShop,
  keepTeamPhone,
  listShopNotes,
  markRoasted,
  openCompany,
  printLabels,
  releaseShop,
  saveNumbersSetting,
  saveTypedWeek,
  setShopHabits,
  writeAboutOrder,
  writeToCustomer,
} from "@eightblocks/contracts";
import { sql } from "kysely";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { adminUrl, type StageForTest, startStage } from "./harness";

// Notices to a team that no other test waits for (docs/JOBS_AND_MESSAGES.md, "To the team of a shop"), as they stand on a phone. Today is
// Thursday, April 15, 2027, 9:12 am. Blue Door is open from 8:00 am until 3:00 pm.

const GUJI = "blue-door/ethiopia-guji-hambela";
const shop = "blue-door";
const params = { shop };

describe.skipIf(!adminUrl)("what the phones of a team show", () => {
  let stage: StageForTest;
  beforeEach(async () => {
    stage = await startStage();
  }, 30_000);
  afterEach(async () => {
    expect(stage.problems).toEqual([]);
    await stage.close();
  });
  const at = (to: string) => stage.given.clock({ to });
  /** Somebody of the team with a phone, and what stands on it. */
  const withPhone = async (who: "ana" | "mia" | "jamie") => {
    const browser = await stage.team(who);
    const token = `phone-of-${who}`;
    const opensTheApp = () =>
      browser.call(keepTeamPhone, { body: { platform: "ios", token, timeZone: "America/Chicago" } });
    await opensTheApp();
    const shows = () => stage.outside.notices.on(token).map((n) => [n.title, n.body]);
    return { browser, shows, opensTheApp };
  };
  const buy = async (o: object = {}) => {
    const dana = await stage.customer();
    const { number } = await stage.given.order({
      email: dana.email,
      name: "Dana Kim",
      lines: [{ coffee: GUJI }],
      ...o,
    });
    return { ...dana, number };
  };

  it("a box without a label, an hour before the shop closes and long before the mail comes", async () => {
    const [ana, jamie] = [await withPhone("ana"), await withPhone("jamie")];
    await jamie.browser.call(setShopHabits, { params, body: { mailComesAt: 17 * 60 } });
    const { number } = await buy({ ship: [shop] });
    await stage.given.until({ number, status: "roasted" });
    await at("2027-04-21T13:55:00-05:00");
    expect(ana.shows().map(([title]) => title)).not.toContain("One box has no label yet");
    await at("2027-04-21T14:02:00-05:00");
    expect(ana.shows()).toContainEqual(["One box has no label yet", "The mail comes at 5:00 pm."]);
    expect((await ana.browser.call(getToday, { params })).mailAt).toBe("2027-04-21T22:00:00.000Z");
    // As soon as the label is there, it leaves the phone.
    await jamie.browser.call(printLabels, { params, body: { boxes: [{ number }] } });
    await stage.given.clock({ minutes: 2 });
    expect(ana.shows().map(([title]) => title)).not.toContain("One box has no label yet");
    // On a Sunday no mail comes.
    await at("2027-04-25T09:00:00-05:00");
    expect((await ana.browser.call(getToday, { params })).mailAt).toBeNull();
  });

  it("a customer who writes back, without the words on a locked phone, and that somebody heard “just roasted”", async () => {
    const { browser, number } = await buy();
    const ana = await withPhone("ana");
    await ana.browser.call(writeToCustomer, {
      params: { shop, number },
      body: { body: "Is drip all right?" },
    });
    await stage.settle();
    await browser.call(writeAboutOrder, {
      params: { number },
      body: { body: "Drip is fine!", with: "shop" },
    });
    await stage.settle();
    expect(ana.shows().at(-1)?.[0]).toBe("Dana wrote back");
    expect(JSON.stringify(ana.shows())).not.toContain("Drip is fine");

    await at("2027-04-20T13:00:00-05:00");
    const { roast } = await ana.browser.call(getToday, { params });
    await ana.browser.call(markRoasted, { params: { shop, id: roast?.id ?? "" }, body: { products: null } });
    await stage.given.clock({ minutes: 11 });
    await stage.settle();
    const { notes } = await ana.browser.call(listShopNotes, { params });
    expect(notes[0]?.title).toBe("One person heard: just roasted");
  });

  it("a business that came through the link of the shop, and later the end of its certificate", async () => {
    const ana = await withPhone("ana");
    await stage.given.suppliers();
    const sam = await stage.customer("Sam Ortiz");
    await sam.browser.call(openCompany, {
      body: {
        market: "chicago",
        with: shop,
        name: "Fullerton Studio",
        kind: "cafe",
        drinkers: 12,
        sellsItOn: true,
        address: {
          street: "2333 W Fullerton Ave",
          unit: null,
          city: "Chicago",
          region: "IL",
          postalCode: "60647",
        },
        overruled: true,
        email: sam.email,
      },
    });
    await stage.settle();
    expect(ana.shows()).toContainEqual(["Fullerton Studio asks for your coffee", "They wait for an answer."]);
    const id = await stage.given.accountOf({ company: "fullerton-studio" });
    await ana.browser.call(answerBusinessAccount, {
      params: { shop, id },
      body: { say: "yes", pays: "here" },
    });
    await ana.browser.call(changeBusinessAccount, {
      params: { shop, id },
      body: { pays: "here", certificateFrom: "2024-05-20", note: null },
    });
    await at("2027-04-20T15:00:00Z");
    expect(ana.shows()).toContainEqual(["The resale certificate of Fullerton Studio ends", "On May 20."]);
  });

  it("the month and the income tax, from the numbers of the owner", async () => {
    await stage.given.business();
    const ana = await withPhone("ana");
    for (const [week, now] of [
      ["2027-04-12", "2027-04-20T14:20:00Z"],
      ["2027-04-19", "2027-04-26T11:00:00Z"],
      ["2027-04-26", "2027-05-03T11:00:00Z"],
    ] as const) {
      await at(now);
      await ana.browser.call(saveTypedWeek, {
        params: { shop, week },
        body: { places: { counter: 150_000, website: 90_000, wholesale: 80_000 }, sure: true },
      });
    }
    await at("2027-05-03T12:10:00Z");
    expect(ana.shows()).toContainEqual(["Your April is ready", ""]);
    await ana.browser.call(saveNumbersSetting, { params, body: { incomeTaxBps: 2500 } });
    const { parts } = await ana.browser.call(getIncomeTax, { params });
    expect(parts.find((p) => p.isNext)?.dueOn).toBe("2027-06-15");
    await at("2027-06-10T14:12:00Z");
    expect(ana.shows()).toContainEqual(["Income tax is due on June 15", ""]);
  });

  it("orders are off, and on again", async () => {
    const ana = await withPhone("ana");
    const mike = await stage.us();
    await mike.call(holdShop, { params: { slug: shop }, body: { note: "Your terms are missing." } });
    await stage.settle();
    expect(ana.shows().map(([title]) => title)).toEqual(["No new orders right now"]);
    const again = await stage.us();
    await again.call(releaseShop, { params: { slug: shop }, body: { because: "They sent them" } });
    await stage.given.clock({ minutes: 2 });
    expect(ana.shows()).toEqual([["Orders are on again", ""]]);
  });

  it("a phone that has shown nobody the app for weeks says so, a week before we forget it", async () => {
    const jamie = await withPhone("jamie");
    await stage.given.clock({ days: 52 });
    const once = ["Open the app once", "Or this phone hears nothing from Blue Door Roasters anymore."];
    expect(jamie.shows()).not.toContainEqual(once);
    await stage.given.clock({ days: 2 });
    expect(jamie.shows()).toContainEqual(once);
    // Opened: it stays.
    await jamie.opensTheApp();
    await stage.given.clock({ days: 10 });
    expect(await stage.rows(sql`select id from device`)).toHaveLength(1);
  });

  it("and counts bags as bags, and somebody with two orders as one person", async () => {
    const ana = await withPhone("ana");
    const dana = { email: "dana@example.com", name: "Dana Kim" };
    const numbers = [];
    for (const quantity of [1, 2])
      numbers.push((await stage.given.order({ ...dana, lines: [{ coffee: GUJI, quantity }] })).number);
    for (const number of numbers) await stage.given.until({ number, status: "ready" });
    await at("2027-04-24T13:20:00Z");
    expect(ana.shows()).toContainEqual([
      "Three bags have waited for three days",
      "We remind everybody before their last day.",
    ]);
    const { notes } = await ana.browser.call(listShopNotes, { params });
    expect(notes.map((n) => n.title)).toContain("One person heard: just roasted");
  });
});
