import {
  addDaysOff,
  deleteDaysOff,
  getApplePass,
  getOrder,
  getPlace,
  handOver,
  makeGooglePass,
  markReady,
  savePlace,
  sayNewTime,
  setOtherDay,
  undoHandOver,
} from "@eightblocks/contracts";
import type { WalletCard } from "@eightblocks/core";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { adminUrl, type Browser, type StageForTest, startStage } from "./harness";

// The pickup as a card in the wallet of a phone (App 5.10), over HTTP and on a real database. Blue Door roasts on Tuesday, April 20, 2027. The bags
// are ready on Wednesday from 10:00 am, and it is open from 8:00 am until 3:00 pm.

const params = { shop: "blue-door" };
const GUJI = "blue-door/ethiopia-guji-hambela";
const TYPE = "pass.market.eightblocks.pickup";
const PHONE = "the-name-that-the-iphone-of-dana-gives-itself";
const ADDRESS = "the-address-at-which-it-hears";

interface InFile {
  readonly card: WalletCard;
  readonly asks: { readonly at: string; readonly word: string };
}
/** What Apple's phones read, in Apple's words. */
interface Changed {
  readonly serialNumbers: string[];
  readonly lastUpdated: string;
}
const opened = (file: string | Buffer): InFile =>
  JSON.parse((typeof file === "string" ? Buffer.from(file, "base64") : file).toString("utf8")) as InFile;

describe.skipIf(!adminUrl)("a pickup in a wallet", () => {
  let stage: StageForTest;
  beforeEach(async () => {
    stage = await startStage();
  });
  afterEach(async () => {
    expect(stage.problems).toEqual([]);
    await stage.close();
  });
  const at = (to: string) => stage.given.clock({ to: to.length === 5 ? `2027-04-21T${to}:00-05:00` : to });
  const wallets = () => stage.outside.walletCards;
  const dana = async (more: object = {}) => {
    const c = await stage.customer();
    const { number } = await stage.given.order({
      email: c.email,
      name: "Dana Kim",
      lines: [{ coffee: GUJI }],
      ...more,
    });
    return { ...c, number, params: { number } };
  };
  const ready = async (number: string) => {
    const jamie = await stage.team("jamie");
    await jamie.call(markReady, { params, body: { numbers: [number] } });
    return jamie;
  };

  /** What an iPhone does by itself once somebody has added the card. */
  const phoneWith = (first: InFile) => {
    const { serial } = first.card;
    const ask = async (
      path: string,
      o: {
        readonly method?: "GET" | "POST" | "DELETE";
        readonly says?: object;
        readonly word?: string;
        readonly has?: string;
      } = {},
    ) => {
      const answer = await stage.server.inject({
        method: o.method ?? "GET",
        url: `${new URL(first.asks.at).pathname}/v1${path}`,
        headers: {
          authorization: `ApplePass ${o.word ?? first.asks.word}`,
          ...(o.has ? { "if-modified-since": o.has } : {}),
        },
        ...(o.says ? { payload: o.says } : {}),
      });
      return { status: answer.statusCode, headers: answer.headers, bytes: answer.rawPayload };
    };
    const place = `/devices/${PHONE}/registrations/${TYPE}`;
    return {
      ask,
      serial,
      begins: async (word?: string) =>
        (
          await ask(`${place}/${serial}`, {
            method: "POST",
            says: { pushToken: ADDRESS },
            ...(word ? { word } : {}),
          })
        ).status,
      throwsAway: async () => (await ask(`${place}/${serial}`, { method: "DELETE" })).status,
      changed: async (since?: string) => {
        const { status, bytes } = await ask(`${place}${since ? `?passesUpdatedSince=${since}` : ""}`);
        const said = status === 200 ? (JSON.parse(String(bytes)) as Changed) : null;
        return { status, serials: said?.serialNumbers ?? [], until: said?.lastUpdated ?? "" };
      },
      newest: (has?: string) => ask(`/passes/${TYPE}/${serial}`, has ? { has } : {}),
    };
  };
  const takes = async (b: Browser, number: string) =>
    opened((await b.call(getApplePass, { params: { number } })).file);

  it("says where and when, changes when the bag is ready, and ends with the hand-over", async () => {
    const d = await dana();
    const page = await d.browser.call(getOrder, { params: d.params });
    expect(page.wallet).toEqual({ apple: true, google: true });
    const first = await takes(d.browser, d.number);
    expect(first.card).toMatchObject({
      about: "Pick up at Blue Door",
      when: { label: "Pick up", says: "Wed, Apr 21" },
      name: { says: "Dana Kim" },
      at: { says: "Blue Door Roasters" },
      rows: [{ label: "Wed, Apr 21", says: "10:00 am to 3:00 pm" }],
      isOver: false,
    });
    expect(first.card.scan.holds).toContain(
      `/roaster/blue-door/orders/${d.number}?code=${page.pickup?.code}`,
    );
    expect(first.asks.at).toMatch(/\/v1\/wallet$/);
    // Once more is the same card.
    expect((await takes(d.browser, d.number)).card.serial).toBe(first.card.serial);

    const phone = phoneWith(first);
    expect(await phone.begins()).toBe(201);
    expect(await phone.begins()).toBe(200);
    const before = await phone.changed();
    expect(before.serials).toEqual([phone.serial]);
    expect((await phone.changed(before.until)).status).toBe(204);

    await stage.given.until({ number: d.number, status: "roasted" });
    await at("09:30");
    const jamie = await ready(d.number);
    await stage.settle();
    expect(wallets().told).toEqual([ADDRESS]);
    expect((await phone.changed(before.until)).serials).toEqual([phone.serial]);
    const answer = await phone.newest();
    expect(answer.headers["content-type"]).toBe("application/vnd.apple.pkpass");
    expect(opened(answer.bytes).card).toMatchObject({
      when: { says: "Ready" },
      rows: [
        { label: "Wed, Apr 21", says: "8:00 am to 3:00 pm" },
        { label: "Kept until", says: "Wed, Apr 28" },
      ],
    });
    // The phone has it. So nothing goes over the line the next time.
    expect((await phone.newest(String(answer.headers["last-modified"]))).status).toBe(304);

    await jamie.call(handOver, { params: { ...params, number: d.number }, body: { proof: "name" } });
    await stage.settle();
    expect(wallets().told).toHaveLength(2);
    expect(opened((await phone.newest()).bytes).card).toMatchObject({
      isOver: true,
      when: { label: "Picked up" },
    });
    expect((await d.browser.call(getOrder, { params: d.params })).wallet).toBeNull();
    // It was the wrong name. The card comes back.
    await jamie.call(undoHandOver, { params: { ...params, number: d.number } });
    await stage.settle();
    expect(opened((await phone.newest()).bytes).card).toMatchObject({
      isOver: false,
      when: { says: "Ready" },
    });
  });

  it("names only the bags that they get: not the one that was stopped", async () => {
    const d = await dana({
      lines: [{ coffee: GUJI, quantity: 2 }, { coffee: "blue-door/rwanda-nyamasheke" }],
    });
    const phone = phoneWith(await takes(d.browser, d.number));
    await phone.begins();
    const says = async () => JSON.stringify(opened((await phone.newest()).bytes).card);
    expect(await says()).toContain("Nyamasheke");
    await stage.given.until({ number: d.number, status: "roasted" });
    await stage.given.stopBatch({
      shop: "blue-door",
      coffee: "rwanda-nyamasheke",
      roastedOn: "2027-04-20",
      kind: "quality",
      message: "It tastes of smoke.",
    });
    await stage.settle();
    expect(wallets().told.length).toBeGreaterThan(0);
    expect(await says()).not.toContain("Nyamasheke");
    expect(await says()).toContain("Guji Hambela");
  });

  it("lies at Google, too, and changes there", async () => {
    const d = await dana();
    const { opens } = await d.browser.call(makeGooglePass, { params: d.params });
    const [serial = ""] = [...wallets().atGoogle.keys()];
    expect(opens).toBe(`https://pay.google.com/gp/v/save/pretend.${serial}`);
    expect(wallets().atGoogle.get(serial)?.when.says).toBe("Wed, Apr 21");
    await stage.given.until({ number: d.number, status: "roasted" });
    await at("09:30");
    await ready(d.number);
    await stage.settle();
    expect(wallets().atGoogle.get(serial)?.when.says).toBe("Ready");
    // Nobody with an iPhone has this one.
    expect(wallets().told).toEqual([]);
  });

  it("has the hours of the next day once the shop is closed, and other hours at once", async () => {
    const d = await dana();
    const phone = phoneWith(await takes(d.browser, d.number));
    await phone.begins();
    await stage.given.until({ number: d.number, status: "roasted" });
    await at("09:30");
    await ready(d.number);
    await at("15:01");
    const says = async () => opened((await phone.newest()).bytes).card.rows.find((r) => r.key === "open");
    expect(await says()).toMatchObject({ label: "Thu, Apr 22", says: "8:00 am to 3:00 pm" });
    const told = wallets().told.length;
    const ana = await stage.team("ana");
    await ana.call(setOtherDay, {
      params: { ...params, day: "2027-04-22" },
      body: { isClosed: false, opens: null, closes: 720, note: null },
    });
    await stage.settle();
    expect(wallets().told).toHaveLength(told + 1);
    expect(await says()).toMatchObject({ says: "8:00 am to 12:00 pm" });
  });

  it("hears of new hours, days off and a later hour, although nobody has touched the order", async () => {
    const d = await dana();
    const phone = phoneWith(await takes(d.browser, d.number));
    await phone.begins();
    const ana = await stage.team("ana");
    const open = async () => {
      await stage.settle();
      return opened((await phone.newest()).bytes).card.rows.find((r) => r.key === "open");
    };
    const { hours } = await ana.call(getPlace, { params });
    await ana.call(savePlace, {
      params,
      body: { hours: hours.map((h) => (h.weekday === 3 ? { ...h, closes: 13 * 60 } : h)) },
    });
    expect(await open()).toMatchObject({ label: "Wed, Apr 21", says: "10:00 am to 1:00 pm" });
    // The hour has passed, and the card promises nothing. Then the shop names a new one.
    await stage.given.until({ number: d.number, status: "roasted" });
    await at("10:20");
    await ana.call(sayNewTime, {
      params,
      body: { roastOn: null, numbers: [d.number], at: "2027-04-21T17:00:00Z" },
    });
    expect(await open()).toMatchObject({ label: "Wed, Apr 21", says: "12:00 pm to 1:00 pm" });
    // On the shelf, and the next day the shop stays closed.
    await ready(d.number);
    await at("14:00");
    expect(await open()).toMatchObject({ label: "Thu, Apr 22" });
    const { id } = await ana.call(addDaysOff, {
      params,
      body: { from: "2027-04-22", until: "2027-04-22", reason: null },
    });
    expect(await open()).toMatchObject({ label: "Fri, Apr 23" });
    await ana.call(deleteDaysOff, { params: { ...params, id } });
    expect(await open()).toMatchObject({ label: "Thu, Apr 22" });
  });

  it("answers only a phone that has the card", async () => {
    const d = await dana();
    const first = await takes(d.browser, d.number);
    const phone = phoneWith(first);
    expect(await phone.begins("a-word-that-somebody-has-made-up")).toBe(401);
    // The word of another card.
    const other = await dana();
    const theirs = await takes(other.browser, other.number);
    expect((await phone.ask(`/passes/${TYPE}/${phone.serial}`, { word: theirs.asks.word })).status).toBe(401);
    expect((await phone.ask(`/passes/pass.of.somebody.else/${phone.serial}`)).status).toBe(401);
    expect((await phone.ask(`/passes/${TYPE}/no-number`)).status).toBe(404);
    expect((await phone.changed()).status).toBe(404);
    // Only whoever has bought it gets one.
    expect((await other.browser.ask(getApplePass, { params: d.params })).status).toBe(404);
    // What a phone could not do with it lands in our log, and nothing breaks.
    expect((await phone.ask("/log", { method: "POST", says: { logs: ["It does not fit"] } })).status).toBe(
      200,
    );
  });

  it("forgets a phone that has thrown it away", async () => {
    const d = await dana();
    const phone = phoneWith(await takes(d.browser, d.number));
    await phone.begins();
    expect(await phone.throwsAway()).toBe(200);
    expect((await phone.changed()).status).toBe(404);
    await phone.begins();
    wallets().gone.add(ADDRESS);
    await stage.given.until({ number: d.number, status: "roasted" });
    await at("09:30");
    await ready(d.number);
    await stage.settle();
    expect((await phone.changed()).status).toBe(404);
  });

  it("tells us a month and a week before Apple's paper for the cards ends", async () => {
    wallets().appleUntil = new Date("2027-06-10T12:00:00Z");
    const rang = async () =>
      (await stage.given.alarms())
        .filter((a) => a.title.startsWith("Cards for Apple Wallet"))
        .map(({ title, loud }) => ({ title, loud }));
    await stage.given.clock({ to: "2027-05-10T15:00:00Z" });
    expect(await rang()).toEqual([]);
    const quiet = { title: "Cards for Apple Wallet end on Jun 10", loud: false };
    await stage.given.clock({ to: "2027-05-12T15:00:00Z" });
    expect(await rang()).toEqual([quiet]);
    await stage.given.clock({ to: "2027-05-13T15:00:00Z" });
    expect(await rang()).toEqual([quiet]);
    await stage.given.clock({ to: "2027-06-04T15:00:00Z" });
    expect(await rang()).toHaveLength(2);
    expect(await rang()).toContainEqual({ ...quiet, loud: true });
  });

  it("is only for a bag that somebody picks up, and only where we have the papers for it", async () => {
    const box = await dana({ ship: ["blue-door"] });
    expect((await box.browser.call(getOrder, { params: box.params })).wallet).toBeNull();
    expect((await box.browser.ask(getApplePass, { params: box.params })).status).toBe(409);
    const d = await dana();
    wallets().ready = { apple: false, google: true };
    expect((await d.browser.call(getOrder, { params: d.params })).wallet).toEqual({
      apple: false,
      google: true,
    });
    expect((await d.browser.ask(getApplePass, { params: d.params })).status).toBe(404);
    wallets().ready = { apple: false, google: false };
    expect((await d.browser.call(getOrder, { params: d.params })).wallet).toBeNull();
  });
});
