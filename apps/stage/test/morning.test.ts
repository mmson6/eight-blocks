import {
  addCoffee,
  answerChoice,
  buyItAgain,
  follow,
  followByEmail,
  getOrder,
  getRoastDays,
  getShopOrder,
  getTalk,
  joinWaitlist,
  openReceipt,
  setCoffeeState,
  setEmailTopic,
  unfollow,
  wasItAllRight,
} from "@eightblocks/contracts";
import { sql } from "kysely";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { adminUrl, type StageForTest, startStage } from "./harness";

// Eight o'clock in the morning (docs/JOBS_AND_MESSAGES.md, "At a fixed hour"). Today is Thursday, April 15, 2027.
// Blue Door roasts on Tuesdays and Thursdays and closes the evening before. Cedar & Sons roasts on Fridays.

const GUJI = "blue-door/ethiopia-guji-hambela";
const shop = "blue-door";
const at8 = (day: string) => `${day}T13:05:00Z`;

describe.skipIf(!adminUrl)("a word in the morning", () => {
  let stage: StageForTest;
  beforeEach(async () => {
    stage = await startStage();
  });
  afterEach(async () => {
    expect(stage.problems).toEqual([]);
    await stage.close();
  });
  const mails = async (to: string) =>
    (await stage.given.mails({ to })).map((m) => ({ template: m.template, subject: m.subject })).reverse();
  const last = async (to: string) => {
    const [mail] = await stage.given.mails({ to });
    if (!mail) throw new Error(`No mail to ${to}`);
    return mail;
  };
  const links = (html: string): string[] =>
    [...html.matchAll(/href="([^"]+)"/g)].map((m) => (m[1] ?? "").replace(/&amp;/g, "&"));

  it("tells followers on the last day to order, with an account or without, and nobody twice", async () => {
    const dana = await stage.customer();
    await dana.browser.call(follow, { params: { shop } });
    await stage.browser().call(followByEmail, { params: { shop }, body: { email: "sam@example.com" } });
    // Lee is in Tuesday's roast already.
    await stage.browser().call(followByEmail, { params: { shop }, body: { email: "lee@example.com" } });
    await stage.given.order({ email: "lee@example.com", name: "Lee Park", lines: [{ coffee: GUJI }] });

    await stage.given.clock({ to: "2027-04-19T12:50:00Z" });
    expect(await mails(dana.email)).toEqual([]);
    await stage.given.clock({ to: at8("2027-04-19") });
    const tomorrow = {
      template: "roast_day",
      subject: "Blue Door roasts tomorrow. Order by 6:00 pm today",
    };
    expect(await mails(dana.email)).toEqual([tomorrow]);
    expect(await mails("sam@example.com")).toEqual([tomorrow]);
    expect((await mails("lee@example.com")).map((m) => m.template)).not.toContain("roast_day");
    const mail = await last("sam@example.com");
    expect(mail.text).toContain("Tomorrow’s roast at Blue Door");
    expect(mail.text).toContain("Ethiopia Guji Hambela, jasmine, peach, black tea, $22");
    expect(mail.text).toContain("You follow Blue Door Roasters.");
    expect(mail.stopUrl).toBeDefined();

    // Once a morning, and before each of its two roasts.
    await stage.given.clock({ to: "2027-04-19T15:05:00Z" });
    expect(await mails(dana.email)).toHaveLength(1);
    await stage.given.clock({ to: at8("2027-04-21") });
    expect(await mails(dana.email)).toHaveLength(2);
    expect((await mails("lee@example.com")).map((m) => m.template)).toContain("roast_day");
  });

  it("does not invite somebody who still has to say what they want there", async () => {
    const dana = await stage.customer();
    await dana.browser.call(follow, { params: { shop } });
    const { number } = await stage.given.order({ email: dana.email, lines: [{ coffee: GUJI }] });
    await stage.given.clock({ to: "2027-04-20T22:00:00Z" });
    await stage.given.cannotMake({ number });
    // "Pick what works", and not "Blue Door roasts tomorrow" on top.
    await stage.given.clock({ to: at8("2027-04-21") });
    expect((await mails(dana.email)).map((m) => m.template)).toContain("cannot_make");
    expect((await mails(dana.email)).map((m) => m.template)).not.toContain("roast_day");
    await dana.browser.call(answerChoice, { params: { number }, body: { option: "refund" } });
    await stage.given.clock({ to: at8("2027-04-26") });
    expect((await mails(dana.email)).map((m) => m.template)).toContain("roast_day");
  });

  it("says which coffee nobody can order anymore after this roast", async () => {
    await stage.browser().call(followByEmail, { params: { shop }, body: { email: "sam@example.com" } });
    const rwanda = { table: "product", where: { slug: "rwanda-nyamasheke" } } as const;
    await stage.given.change({ ...rwanda, set: { on_sale_until: "2027-04-29" } });
    await stage.given.clock({ to: at8("2027-04-19") });
    // It has one more Tuesday.
    expect((await last("sam@example.com")).text).not.toContain("the last roast");
    await stage.given.clock({ to: at8("2027-04-26") });
    const { text } = await last("sam@example.com");
    expect(text).toContain("It is the last roast of Rwanda Nyamasheke.");
    // What ends stands before everything else.
    expect(text.indexOf("Rwanda Nyamasheke, orange")).toBeLessThan(text.indexOf("Ethiopia Guji Hambela"));
  });

  it("stops with one switch, and with the link in the email", async () => {
    const dana = await stage.customer();
    await dana.browser.call(follow, { params: { shop } });
    await stage.browser().call(followByEmail, { params: { shop }, body: { email: "sam@example.com" } });
    await stage.given.clock({ to: at8("2027-04-19") });
    const { stopUrl } = await last("sam@example.com");
    const stopped = await stage.browser().raw({ method: "POST", url: new URL(stopUrl ?? "").pathname });
    expect(stopped.statusCode).toBeLessThan(300);
    await dana.browser.call(setEmailTopic, { params: { topic: "roast_days" }, body: { on: false } });
    await stage.given.clock({ to: at8("2027-04-21") });
    expect(await mails("sam@example.com")).toHaveLength(1);
    expect(await mails(dana.email)).toHaveLength(1);
  });

  it("remembers an email that did not arrive, and never sells to somebody who called it spam", async () => {
    const dana = await stage.customer();
    await dana.browser.call(follow, { params: { shop } });
    const { number } = await stage.given.order({ email: "typo@example.com", lines: [{ coffee: GUJI }] });
    const news = (kind: "came_back" | "spam", ref: string) =>
      stage.browser().raw({
        method: "POST",
        url: "/v1/shop/webhooks/mail",
        body: { kind, ref },
        headers: { "svix-id": "msg_1", "svix-timestamp": "1807799999", "svix-signature": "fake" },
      });
    const ana = await stage.team("ana");
    const order = () => ana.call(getShopOrder, { params: { shop, number } });
    expect((await order()).emailFails).toBe(false);
    await news("came_back", (await last("typo@example.com")).id);
    expect((await order()).emailFails).toBe(true);

    await stage.given.clock({ to: at8("2027-04-19") });
    expect(await mails(dana.email)).toHaveLength(1);
    await news("spam", (await last(dana.email)).id);
    await stage.given.clock({ to: at8("2027-04-21") });
    expect(await mails(dana.email)).toHaveLength(1);
    // About their own orders they still hear.
    await stage.given.order({ email: dana.email, lines: [{ coffee: GUJI }] });
    expect((await mails(dana.email)).map((m) => m.template)).toEqual(["roast_day", "receipt"]);
  });

  it("puts two shops into one email, and sends only one a day", async () => {
    const dana = await stage.customer();
    for (const s of [shop, "cedar-and-sons", "north-branch"]) {
      await dana.browser.call(follow, { params: { shop: s } });
    }
    // Both of them roast on Thursday, and close on Wednesday.
    await stage.given.clock({ to: at8("2027-04-21") });
    const [both] = await mails(dana.email);
    expect(both).toEqual({ template: "roast_day", subject: "Blue Door and North Branch roast tomorrow" });
    // A coffee is new on the same Thursday morning on which Cedar & Sons closes. The nearer date goes first.
    const ana = await stage.team("ana");
    const { days } = await ana.call(getRoastDays, { params: { shop } });
    await ana.call(addCoffee, {
      params: { shop },
      body: {
        name: "Kenya Kiambu",
        taste: "fruity_bright",
        notes: ["plum"],
        cents: 2400,
        days: days.map((d) => d.id),
        publish: true,
      },
    });
    await stage.given.clock({ to: at8("2027-04-22") });
    expect(await mails(dana.email)).toHaveLength(2);
    expect((await mails(dana.email))[1]).toEqual({
      template: "roast_day",
      subject: "Cedar & Sons roasts tomorrow. Order by 6:00 pm today",
    });
    await stage.given.clock({ to: at8("2027-04-23") });
    expect((await mails(dana.email))[2]).toEqual({
      template: "coffee_news",
      subject: "New at Blue Door: Kenya Kiambu",
    });
    await stage.given.clock({ to: at8("2027-04-24") });
    expect(await mails(dana.email)).toHaveLength(3);
  });

  it("says when a coffee is back, and when one appears that somebody had searched for", async () => {
    const ana = await stage.team("ana");
    const { id } = await stage.world.db
      .selectFrom("product")
      .select("id")
      .where("slug", "=", "ethiopia-guji-hambela")
      .executeTakeFirstOrThrow();
    await ana.call(setCoffeeState, { params: { shop, id }, body: { state: "sold_out" } });
    const ask = stage.browser();
    await ask.call(joinWaitlist, {
      body: { about: "product_back", productId: id, email: "sam@example.com" },
    });
    await ask.call(joinWaitlist, {
      body: { about: "search_match", words: "Hambela", market: "chicago", email: "lee@example.com" },
    });
    await stage.given.clock({ to: at8("2027-04-16") });
    expect(await mails("sam@example.com")).toEqual([]);
    await ana.call(setCoffeeState, { params: { shop, id }, body: { state: "on_sale" } });
    await stage.given.clock({ to: at8("2027-04-17") });
    expect(await mails("sam@example.com")).toEqual([
      { template: "coffee_news", subject: "Ethiopia Guji Hambela is back at Blue Door" },
    ]);
    expect((await last("sam@example.com")).text).toContain(
      "Blue Door roasts it on Tue, Apr 20. Order by Mon, Apr 19, 6:00 pm.",
    );
    expect(await mails("lee@example.com")).toEqual([
      { template: "coffee_news", subject: "A coffee you searched for is here: Ethiopia Guji Hambela" },
    ]);
    // It was the only email about it.
    await stage.given.clock({ to: at8("2027-04-18") });
    expect(await mails("sam@example.com")).toHaveLength(1);
  });

  it("tells about a new roaster only who switched it on", async () => {
    const [dana, lee] = [await stage.customer(), await stage.customer("Lee Park")];
    await dana.browser.call(setEmailTopic, { params: { topic: "openings" }, body: { on: true } });
    // North Branch opened yesterday: its fees began then.
    await stage.world.run(sql`
      update roastery_fee_assignment set starts_at = '2027-04-15T14:00:00Z'
      where roastery_id = (select id from roastery where slug = 'north-branch')`);
    await stage.given.clock({ to: at8("2027-04-16") });
    expect(await mails(dana.email)).toEqual([
      { template: "roaster_near_you", subject: "New near you: North Branch Roasting" },
    ]);
    expect(await mails(lee.email)).toEqual([]);
    await stage.given.clock({ to: at8("2027-04-17") });
    expect(await mails(dana.email)).toHaveLength(1);
  });

  it("asks once about a coffee that was new to them, a week later", async () => {
    const dana = await stage.customer();
    const { number } = await stage.given.order({
      email: dana.email,
      lines: [{ coffee: GUJI }, { coffee: "blue-door/rwanda-nyamasheke" }],
    });
    await stage.given.until({ number, status: "handed_over" });
    await dana.browser.call(unfollow, { params: { shop } });
    const got = new Date((await dana.browser.call(getOrder, { params: { number } })).gotItAt ?? "");
    const day = (after: number) => new Date(got.getTime() + after * 86_400_000).toISOString().slice(0, 10);
    const questions = async () => (await mails(dana.email)).filter((m) => m.template === "buy_it_again");
    await stage.given.clock({ to: at8(day(6)) });
    expect(await questions()).toEqual([]);
    await stage.given.clock({ to: at8(day(7)) });
    expect(await questions()).toEqual([
      { template: "buy_it_again", subject: "One question about your Ethiopia Guji Hambela" },
    ]);
    const { html } = await last(dana.email);
    const yes = links(html).find((l) => l.includes("answer=yes")) ?? "";
    expect(yes).toContain(`/orders/${number}/again?item=`);
    expect(links(html).some((l) => l.includes("/coffee/blue-door/ethiopia-guji-hambela?grams=340"))).toBe(
      true,
    );
    // Two coffees in one order are one question.
    await stage.given.clock({ to: at8(day(8)) });
    expect(await questions()).toHaveLength(1);

    const item = new URL(yes).searchParams.get("item") ?? "";
    await dana.browser.call(buyItAgain, {
      params: { number },
      body: { item, again: true, because: null, note: null },
    });
  });

  it("asks whether it was all right after a problem, and a person reads every no", async () => {
    const { number } = await stage.given.order({ email: "dana@example.com", lines: [{ coffee: GUJI }] });
    await stage.given.until({ number, status: "handed_over" });
    await stage.given.report({ number, kind: "missing_bag", wants: "refund" });
    const now = stage.outside.clock.now();
    const day = (after: number) => new Date(now.getTime() + after * 86_400_000).toISOString().slice(0, 10);
    await stage.given.clock({ to: at8(day(7)) });
    const asked = (await mails("dana@example.com")).map((m) => m.template);
    expect(asked).toContain("was_it_all_right");
    expect(asked).not.toContain("buy_it_again");
    const mail = await last("dana@example.com");
    expect(mail.text).toContain(
      `You told us about ${number}: a bag is missing, and your money went back on `,
    );

    // Somebody without an account opens it with the key in the link.
    const no = new URL(links(mail.html).find((l) => l.includes("answer%3Dno")) ?? "");
    const browser = stage.browser();
    await browser.call(openReceipt, { params: { token: no.pathname.split("/").at(-1) ?? "" } });
    const report = /report\/([0-9a-f-]+)\/right/.exec(no.searchParams.get("to") ?? "")?.[1] ?? "";
    await browser.call(wasItAllRight, {
      params: { number },
      body: { yes: false, report, note: "The money has not arrived yet." },
    });
    expect(await browser.call(getTalk, { params: { number } })).toMatchObject({
      status: "open",
      wasAllRight: false,
      lines: [
        { author: "customer", body: "#not_really" },
        { author: "customer", body: "The money has not arrived yet." },
      ],
    });
    // Answered once.
    const again = await browser.ask(wasItAllRight, { params: { number }, body: { yes: true, report } });
    expect(again.code).toBe("too_late");
  });
});
