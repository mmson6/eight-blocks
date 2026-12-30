import {
  follow,
  getPhoneTopics,
  getShelf,
  keepPhone,
  listNotices,
  type PhoneTopic,
  saveTaste,
  setPhoneTopic,
  signOutElsewhere,
} from "@eightblocks/contracts";
import { localTime } from "@eightblocks/core";
import { sql } from "kysely";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { adminUrl, type Browser, type StageForTest, startStage } from "./harness";

// What a phone shows on its lock screen, and what stands in the list of notices (App 0.8, 1.12, 2.7, 8.17), over HTTP and on a real
// database. Today is Thursday, April 15, 2027. Blue Door roasts on Tuesdays, and Cedar & Sons on Fridays.

const GUJI = "blue-door/ethiopia-guji-hambela";
const PINK = "cedar-and-sons/colombia-pink-bourbon";
const ZONE = "America/Chicago";
const PHONE = "the-address-of-the-iphone-of-dana";

describe.skipIf(!adminUrl)("notices", () => {
  let stage: StageForTest;
  let dana: { email: string; browser: Browser };
  beforeEach(async () => {
    stage = await startStage();
    dana = await stage.customer();
  });
  afterEach(async () => {
    expect(stage.problems).toEqual([]);
    await stage.close();
  });
  const keep = (b: Browser, token = PHONE, platform: "ios" | "android" = "ios") =>
    b.call(keepPhone, { body: { platform, token } });
  const want = (topic: PhoneTopic, on = true) =>
    dana.browser.call(setPhoneTopic, { params: { topic }, body: { on } });
  const at = (to: string) => stage.given.clock({ to });
  const shown = (token = PHONE) => stage.outside.notices.on(token);
  const kinds = (token = PHONE) => shown(token).map((n) => n.kind);
  const list = async () => (await dana.browser.call(listNotices, {})).notices;
  /** Whoever buys somewhere follows them, and hears of their roasts, too. */
  const aboutIt = (all: string[]) => all.filter((kind) => kind !== "roast_day");
  const order = async (coffee = GUJI, o: { ship?: string[]; quantity?: number } = {}) => {
    const { number } = await stage.given.order({
      email: dana.email,
      lines: [{ coffee, quantity: o.quantity ?? 1 }],
      ...(o.ship ? { ship: o.ship } : {}),
    });
    return number;
  };

  it("follow an order on the phone, and every one of them is an email, too", async () => {
    await keep(dana.browser);
    const number = await order();
    // They have just paid with the app in their hand. It is only in the list.
    expect(shown()).toEqual([]);
    expect(await list()).toMatchObject([
      {
        kind: "receipt",
        title: "Order in",
        body: "Guji Hambela roasts Tue, Apr 20.",
        opens: `/orders/${number}`,
      },
    ]);
    await stage.given.until({ number, status: "ready" });
    await stage.given.until({ number, status: "handed_over" });
    expect(shown()).toMatchObject([
      {
        kind: "just_roasted",
        title: "Just roasted",
        body: "Your Guji Hambela is ready Wednesday from 10:00 am.",
        opens: `/orders/${number}`,
        pile: number,
        topic: "orders",
        urgent: false,
      },
      { kind: "ready", body: "Your Guji Hambela is on the shelf. Blue Door is open until 3:00 pm." },
      { kind: "picked_up", title: "Picked up" },
    ]);
    const steps = ["receipt", "just_roasted", "ready", "picked_up"];
    expect(aboutIt(await stage.mailsTo(dana.email))).toEqual(steps);
    const all = await list();
    expect(aboutIt(all.map((n) => n.kind))).toEqual(steps.reverse());
    expect(all[0]?.look?.bag).toContain("/files/");
    // Anybody who walks past can read a lock screen.
    expect(JSON.stringify(shown())).not.toMatch(/\$|Milwaukee/);
  });

  it("follow a box", async () => {
    await keep(dana.browser, PHONE, "android");
    const number = await order(PINK, { ship: ["cedar-and-sons"] });
    await stage.given.until({ number, status: "delivered" });
    expect(shown()).toMatchObject([
      { kind: "just_roasted", body: "Your Pink Bourbon leaves with the mail and arrives Apr 19 to 20." },
      { kind: "shipped", title: "On its way", body: "Your Pink Bourbon arrives Apr 19 to 20." },
      { kind: "delivered", title: "Delivered" },
    ]);
  });

  it("say by themselves what helps, at eight in the morning, once, and never at night", async () => {
    await dana.browser.call(saveTaste, { body: { brew: "pour_over", family: null, bagLastsDays: 14 } });
    await keep(dana.browser);
    for (const topic of ["runs_out", "at_its_best", "roast_days"] as const) await want(topic);
    const number = await order();
    await stage.given.until({ number, status: "handed_over" });
    const before = shown().length;
    // Two weeks and a half, day and night. The worker looks every ten minutes, and the clock of this test every two hours.
    const said: { kind: string; day: string; minutes: number }[] = [];
    await at("2027-04-21T17:05:00Z");
    for (let i = 0; i < 16 * 12; i++) {
      const known = shown().length;
      await stage.given.clock({ minutes: 120 });
      for (const n of shown().slice(known))
        said.push({ kind: n.kind, ...localTime(stage.outside.clock.now(), ZONE) });
    }
    expect(said.map(({ kind, day }) => `${day} ${kind}`)).toEqual([
      // Whoever buys somewhere follows them. Blue Door roasts on Tuesdays and Thursdays.
      "2027-04-26 roast_day",
      // Best from seven days after the roast.
      "2027-04-27 at_its_best",
      "2027-04-28 roast_day",
      // It lasts until May 5, and the roast of May 4 is still in time. So nobody has to hear about that one on Monday again.
      "2027-05-02 runs_out",
      "2027-05-05 roast_day",
    ]);
    for (const { minutes } of said) expect(minutes).toBe(8 * 60 + 5);
    const shelf = shown()
      .slice(before)
      .filter((n) => n.kind !== "roast_day");
    expect(shelf).toMatchObject([
      { title: "Your Guji Hambela is at its best", body: "It rested for seven days. Make a cup today." },
      {
        title: "Your Guji Hambela runs out Wednesday",
        body: "Blue Door roasts it Tuesday. Order by Mon, 6:00 pm.",
        opens: "/shelf/again/blue-door/ethiopia-guji-hambela",
      },
    ]);
    // Only a phone shows them, and what a phone shows is no email any more, if it is only of interest.
    expect(await stage.mailsTo(dana.email)).toEqual([
      "receipt",
      "just_roasted",
      "ready",
      "picked_up",
      "buy_it_again",
    ]);
    expect((await list()).map((n) => n.kind)).toContain("buy_it_again");
  }, 120_000);

  it("say nothing of the shelf to somebody who did not ask", async () => {
    await dana.browser.call(saveTaste, { body: { brew: null, family: null, bagLastsDays: 7 } });
    await keep(dana.browser);
    const number = await order();
    await stage.given.until({ number, status: "handed_over" });
    const before = shown().length;
    // It is empty on Wednesday, and Blue Door roasts on Tuesday.
    await at("2027-04-25T13:05:00Z");
    expect(shown()).toHaveLength(before);
    // She switches it on. Eight o'clock is over for today.
    await want("runs_out");
    await at("2027-04-25T18:00:00Z");
    expect(shown()).toHaveLength(before);
    await at("2027-04-26T13:05:00Z");
    expect(kinds().at(-1)).toBe("runs_out");
  });

  it("come instead of an email that is only of interest, and the email comes if the phone does not answer", async () => {
    const lee = await stage.customer("Lee Park");
    for (const { browser } of [dana, lee]) await browser.call(follow, { params: { shop: "blue-door" } });
    await keep(dana.browser);
    await want("roast_days");
    await at("2027-04-19T13:05:00Z");
    expect(shown()).toMatchObject([
      {
        kind: "roast_day",
        title: "Blue Door roasts Tuesday",
        body: "Order by 6:00 pm today.",
        opens: "/chicago/roasters/blue-door",
      },
    ]);
    expect(await stage.mailsTo(dana.email)).toEqual([]);
    // Without a phone it is an email, as before. It stands in the list, for the day they get the app.
    expect(await stage.mailsTo(lee.email)).toEqual(["roast_day"]);

    stage.outside.notices.silent = true;
    await at("2027-04-26T13:05:00Z");
    expect(await stage.mailsTo(dana.email)).toEqual(["roast_day"]);
    stage.outside.notices.silent = false;
  });

  it("still come to a phone when the emails were stopped", async () => {
    await dana.browser.call(follow, { params: { shop: "blue-door" } });
    await keep(dana.browser);
    await want("roast_days");
    await sql`insert into email_off (email_hash, topic, off_at)
      values (${stage.app.secrets.fingerprint(dana.email)}, 'everything', now())`.execute(stage.world.db);
    await at("2027-04-19T13:05:00Z");
    expect(kinds()).toEqual(["roast_day"]);
    expect(await stage.mailsTo(dana.email)).toEqual([]);
  });

  it("wait for the morning, except the one that matters at night", async () => {
    await keep(dana.browser);
    const number = await order();
    await stage.given.until({ number, status: "handed_over" });
    const before = shown().length;
    // Eleven at night.
    await at("2027-04-23T04:00:00Z");
    const stop = (kind: "quality" | "safety", roastedOn: string) =>
      stage.given.stopBatch({
        shop: "blue-door",
        coffee: "ethiopia-guji-hambela",
        roastedOn,
        kind,
        message: "A piece of metal was found in one bag.",
      });
    await stop("safety", "2027-04-20");
    expect(shown().slice(before)).toMatchObject([
      {
        kind: "do_not_drink",
        title: "Please do not drink this one",
        body: "Your Guji Hambela from Blue Door. Open this to see what to do.",
        opens: expect.stringMatching(new RegExp(`^/orders/${number}/stopped/`)),
        urgent: true,
      },
    ]);
  });

  it("have one switch for each kind, and news about an order is on by itself", async () => {
    const topics = async () => {
      const { topics: all, quiet } = await dana.browser.call(getPhoneTopics, {});
      expect(quiet).toEqual({ from: 21, until: 7 });
      return Object.fromEntries(all.map((t) => [t.topic, `${t.said ? "said " : ""}${t.on ? "on" : "off"}`]));
    };
    expect(await topics()).toEqual({
      orders: "on",
      lock_screen: "on",
      runs_out: "off",
      at_its_best: "off",
      roast_days: "off",
      new_coffee: "off",
      offers: "off",
    });
    await keep(dana.browser);
    await want("orders", false);
    await want("runs_out", false);
    expect(await topics()).toMatchObject({ orders: "said off", runs_out: "said off", offers: "off" });
    const number = await order();
    await stage.given.until({ number, status: "ready" });
    // No phone lights up. The email comes all the same, and the list has it.
    expect(shown()).toEqual([]);
    const steps = ["receipt", "just_roasted", "ready"];
    expect(aboutIt(await stage.mailsTo(dana.email))).toEqual(steps);
    expect(aboutIt((await list()).map((n) => n.kind))).toEqual(steps.reverse());
  });

  it("go to every phone of somebody, and end with the sign-in, the app, or sixty days without it", async () => {
    const { person } = await stage.given.signedIn({ email: dana.email });
    const tablet = await stage.browser().signIn(person);
    await keep(dana.browser);
    await keep(tablet, "the-address-of-the-tablet", "android");
    await stage.given.until({ number: await order(), status: "roasted" });
    await stage.given.clock({ minutes: 15 });
    expect([kinds(), kinds("the-address-of-the-tablet")]).toEqual([["just_roasted"], ["just_roasted"]]);
    const phones = async () =>
      (
        await sql<{ t: string }>`select push_token as t from device order by 1`.execute(stage.world.db)
      ).rows.map((r) => r.t);
    // "Sign out everywhere else" ends the notices there, too.
    await dana.browser.call(signOutElsewhere, {});
    expect(await phones()).toEqual([PHONE]);
    // The phone was given to somebody else.
    const lee = await stage.customer("Lee Park");
    await keep(lee.browser);
    expect(await phones()).toEqual([PHONE]);
    const { rows } = await sql<{ email: string }>`
      select u.email from device d join auth_user u on u.id = d.user_id`.execute(stage.world.db);
    expect(rows).toEqual([{ email: lee.email }]);
    // The app was removed. We hear it with the next notice.
    await keep(dana.browser, "the-new-phone-of-dana");
    stage.outside.notices.gone.add("the-new-phone-of-dana");
    await stage.given.until({ number: await order(PINK), status: "roasted" });
    await stage.given.clock({ minutes: 15 });
    expect(await phones()).toEqual([PHONE]);
    // Nobody has opened the app for two months.
    await stage.given.clock({ days: 61 });
    await stage.given.clock({ days: 1 });
    expect(await phones()).toEqual([]);
  });

  it("belong to one person", async () => {
    await order();
    const lee = await stage.customer("Lee Park");
    expect((await lee.browser.call(listNotices, {})).notices).toEqual([]);
    expect(await list()).toHaveLength(1);
    expect((await stage.browser().ask(listNotices, {})).code).toBe("sign_in");
    expect((await lee.browser.call(getShelf, {})).bags).toEqual([]);
  });
});
