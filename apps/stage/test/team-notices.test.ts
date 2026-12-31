import {
  answerBusinessAccount,
  answerHere,
  answerLetter,
  changeBusinessAccount,
  getIncomeTax,
  getPulse,
  getToday,
  holdShop,
  keepTeamPhone,
  listLetters,
  listShopNotes,
  openCompany,
  printLabels,
  releaseShop,
  saveNumbersSetting,
  saveTypedWeek,
  sayHere,
  setShopHabits,
  writeToUs,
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

  it("somebody is still at the counter, because nobody finds the bag", async () => {
    const jamie = await withPhone("jamie");
    const dana = await buy();
    await stage.given.until({ number: dana.number, status: "ready" });
    await at("2027-04-21T10:12:00-05:00");
    const say = (what: "counter" | "not_found") =>
      dana.browser.call(sayHere, { params: { number: dana.number }, body: { what } });
    await say("counter");
    await stage.settle();
    expect(jamie.shows()).toEqual([["Dana K. is at the counter", "Guji Hambela, 12 oz, whole bean. Paid."]]);
    const [here] = (await jamie.browser.call(getPulse, { params, body: {} })).here;
    await jamie.browser.call(answerHere, {
      params: { shop, id: here?.id ?? "" },
      body: { answer: "one_minute" },
    });
    await stage.given.clock({ minutes: 1 });
    await say("not_found");
    await stage.settle();
    expect(jamie.shows()).toEqual([["Dana K. is still at the counter", "Nobody can find the bag."]]);
  });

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

  it("the same for a shop that only sends boxes, an hour before the mail", async () => {
    const ana = await withPhone("ana");
    await stage.world.change("roastery", { slug: shop }, { pickup_enabled: false });
    await ana.browser.call(setShopHabits, { params, body: { mailComesAt: 17 * 60 } });
    const { number } = await buy({ ship: [shop] });
    await stage.given.until({ number, status: "roasted" });
    await at("2027-04-21T15:55:00-05:00");
    expect(ana.shows().map(([title]) => title)).not.toContain("One box has no label yet");
    await at("2027-04-21T16:02:00-05:00");
    expect(ana.shows()).toContainEqual(["One box has no label yet", "The mail comes at 5:00 pm."]);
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

  it("our answer to a question of the shop, only to whoever asked", async () => {
    const [ana, jamie] = [await withPhone("ana"), await withPhone("jamie")];
    await jamie.browser.call(writeToUs, { body: { body: "Which labels fit the printer?", shop } });
    const us = await stage.us("jamie");
    const { letters } = await us.call(listLetters, { query: {} });
    await us.call(answerLetter, {
      params: { id: letters[0]?.id ?? "" },
      body: { body: "Hi Jamie, those of 2 by 4 inches.", from: null },
    });
    await stage.settle();
    expect(jamie.shows()).toContainEqual(["We answered your question", ""]);
    expect(ana.shows().map(([title]) => title)).not.toContain("We answered your question");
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
