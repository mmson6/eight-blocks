import {
  answerHere,
  getCheckout,
  getLockScreen,
  getPulse,
  handOver,
  keepGuestPhone,
  keepLiveCard,
  keepPhone,
  keepTeamPhone,
  type LiveCard,
  makeFriendLink,
  markReady,
  pay,
  sayHere,
  setLockScreen,
  setOtherDay,
  setPhoneTopic,
  startCheckout,
  tapLockScreen,
  undoHandOver,
} from "@eightblocks/contracts";
import { sql } from "kysely";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { adminUrl, type Browser, type StageForTest, startStage } from "./harness";

// The order on the lock screen (App C.1, C.7), over HTTP and on a real database. Blue Door roasts on Tuesday, April 20, 2027. The bags are ready
// on Wednesday, and it is open from 8:00 am until 3:00 pm.

const shop = "blue-door";
const params = { shop };
const GUJI = "blue-door/ethiopia-guji-hambela";
const IPHONE = "the-address-of-the-iphone-of-dana";
const BEGINS = "the-address-that-begins-a-card-on-it";
const CARD = "the-address-of-the-first-card-there";
const PIXEL = "the-address-of-the-pixel-of-dana";

describe.skipIf(!adminUrl)("the order on the lock screen", () => {
  let stage: StageForTest;
  beforeEach(async () => {
    stage = await startStage();
  });
  afterEach(async () => {
    expect(stage.problems).toEqual([]);
    await stage.close();
  });
  const at = (to: string) => stage.given.clock({ to: to.length === 5 ? `2027-04-21T${to}:00-05:00` : to });
  const notices = () => stage.outside.notices;
  const says = (address: string) => notices().card<LiveCard>(address)?.now.title ?? null;
  const events = () => notices().liveSent.map((s) => `${s.event} ${s.token}`);
  const iphone = (b: Browser, more: object = {}) =>
    b.call(keepPhone, { body: { platform: "ios", token: IPHONE, liveToken: BEGINS, ...more } });
  /** A card brings a key along, and with it the phone can say where the card is. */
  const keyOf = async (b: Browser) =>
    (await b.call(getLockScreen, {})).cards[0]?.key ?? "there is no card at all";
  /** Her bag is roasted, and it is Wednesday morning. */
  const dana = async () => {
    const c = await stage.customer();
    await iphone(c.browser);
    const { number } = await stage.given.order({
      email: c.email,
      name: "Dana Kim",
      lines: [{ coffee: GUJI }],
    });
    await stage.given.until({ number, status: "roasted" });
    return { ...c, number, params: { number } };
  };
  const shelf = async (number: string) => {
    const jamie = await stage.team("jamie");
    await jamie.call(markReady, { params, body: { numbers: [number] } });
    return jamie;
  };

  it("comes by itself when the bag is ready, follows what happens, and leaves with it", async () => {
    const d = await dana();
    await at("09:30");
    const before = notices().sounds.length;
    const jamie = await shelf(d.number);
    // Two minutes for a tap on the wrong name.
    await stage.settle();
    expect(events()).toEqual([]);
    await at("09:33");
    expect(events()).toEqual([`begin ${BEGINS}`]);
    const card = notices().card<LiveCard>(BEGINS);
    expect(card).toMatchObject({
      number: d.number,
      opens: `/orders/${d.number}`,
      now: { title: "Ready at Blue Door", time: { label: "Open until", hour: "3:00", half: "pm" } },
      turns: "2027-04-21T20:00:00.000Z",
      next: { title: "Blue Door is closed now", line: "Open again on Thursday at 8:00 am" },
    });
    // One sound: that of the notice.
    expect(notices().sounds).toHaveLength(before + 1);

    // The phone tells where its card is, and from then on changes go there.
    await d.browser.call(keepLiveCard, { body: { key: await keyOf(d.browser), phone: IPHONE, token: CARD } });
    await stage.settle();
    expect(events()).toHaveLength(1);

    // Somebody can hear it: Jamie has the app of the shop.
    await jamie.call(keepTeamPhone, {
      body: { platform: "ios", token: "the-address-of-the-phone-of-jamie", timeZone: "America/Chicago" },
    });
    // The app is closed, and nobody has to be signed in for this.
    const nobody = await stage.browser();
    const key = card?.key ?? "";
    const told = await nobody.call(tapLockScreen, { body: { key, what: "here" } });
    expect(told.card?.now).toMatchObject({ title: "We told Blue Door", name: "Dana Kim", here: null });
    await stage.settle();
    expect(says(CARD)).toBe("We told Blue Door");
    const pulse = await jamie.call(getPulse, { params, body: { stamp: null } } as never);
    const arrival = (pulse as unknown as { here: { id: string }[] }).here[0]?.id ?? "";
    await jamie.call(answerHere, { params: { shop, id: arrival }, body: { answer: "one_minute" } } as never);
    await stage.settle();
    expect(says(CARD)).toBe("They saw it. One minute");
    // Nobody comes. The phone says it by itself, and our server a moment later, too.
    expect(notices().card<LiveCard>(CARD)?.next?.title).toBe("Say your name");
    await at("09:38");
    expect(says(CARD)).toBe("Say your name");

    await jamie.call(handOver, { params: { shop, number: d.number }, body: { proof: "name" } } as never);
    await stage.settle();
    expect(events().at(-1)).toBe(`end ${CARD}`);
    expect(says(CARD)).toBeNull();
    expect((await nobody.ask(tapLockScreen, { body: { key, what: "here" } })).code).toBe("too_late");

    // It was the bag of somebody else. The order comes back.
    await jamie.call(undoHandOver, { params: { shop, number: d.number }, body: {} } as never);
    await stage.settle();
    expect(events().at(-1)).toBe(`begin ${BEGINS}`);
    expect(says(BEGINS)).toBe("Ready at Blue Door");
  });

  it("appears in the morning when it was ready in the evening, and leaves when the shop closes", async () => {
    const d = await dana();
    await at("2027-04-20T21:00:00-05:00");
    await shelf(d.number);
    await at("07:40");
    expect(events()).toEqual([]);
    await at("08:01");
    expect(says(BEGINS)).toBe("Ready at Blue Door");
    await d.browser.call(keepLiveCard, { body: { key: await keyOf(d.browser), phone: IPHONE, token: CARD } });
    // The shop closes earlier. The lock screen says so at once.
    await (await stage.team("ana")).call(setOtherDay, {
      params: { shop, day: "2027-04-21" },
      body: { isClosed: false, opens: null, closes: 780, note: null },
    });
    await stage.settle();
    expect(notices().card<LiveCard>(CARD)?.now.time).toMatchObject({ hour: "1:00", half: "pm" });
    await at("13:01");
    expect(events().at(-1)).toBe(`end ${CARD}`);

    // On Thursday it is not there. "I am coming today" brings it back, on this phone by itself and on the others through us.
    await at("2027-04-22T08:20:00-05:00");
    const before = events().length;
    const { card } = await d.browser.call(setLockScreen, {
      params: d.params,
      body: { today: true, phone: IPHONE },
    });
    expect(card?.now.title).toBe("Ready at Blue Door");
    await stage.settle();
    expect(events()).toHaveLength(before);
    const second = "the-address-of-the-second-card-there";
    await d.browser.call(keepLiveCard, {
      body: { key: await keyOf(d.browser), phone: IPHONE, token: second },
    });
    await stage.settle();
    expect(says(second)).toBe("Ready at Blue Door");
    // Not today after all.
    await d.browser.call(tapLockScreen, { body: { key: card?.key ?? "", what: "not_today" } });
    await stage.settle();
    expect(events().at(-1)).toBe(`end ${second}`);
    expect((await d.browser.call(getLockScreen, {})).cards).toEqual([]);
    await at("2027-04-22T10:00:00-05:00");
    expect(events().at(-1)).toBe(`end ${second}`);

    // And on the last day by itself.
    await at("2027-04-28T08:01:00-05:00");
    expect(events().at(-1)).toBe(`begin ${BEGINS}`);
  });

  it("begins once more before Apple takes it away", async () => {
    const d = await dana();
    await (await stage.team("ana")).call(setOtherDay, {
      params: { shop, day: "2027-04-21" },
      body: { isClosed: false, opens: null, closes: 1140, note: null },
    });
    await at("2027-04-20T21:00:00-05:00");
    await shelf(d.number);
    await at("08:01");
    await d.browser.call(keepLiveCard, { body: { key: await keyOf(d.browser), phone: IPHONE, token: CARD } });
    await stage.settle();
    await at("15:50");
    expect(events().slice(-2)).toEqual([`end ${CARD}`, `begin ${BEGINS}`]);
    expect(says(BEGINS)).toBe("Ready at Blue Door");
  });

  it("works for a phone without an account, and Android shows it as a notice that stays", async () => {
    const guest = await stage.browser();
    const [guji] = await stage.rows(sql`
      select v.id, p.roastery_id from product_variant v join product p on p.id = v.product_id join roastery r on r.id = p.roastery_id
      where r.slug = 'blue-door' and p.slug = 'ethiopia-guji-hambela' and v.size_label = '12 oz'`);
    const line = {
      variantId: String(guji?.id),
      grind: "whole_bean",
      quantity: 1,
      from: "roast",
      saw: null,
    } as const;
    const { checkoutId, bag } = await guest.call(startCheckout, {
      body: {
        lines: [line],
        shops: [{ roasteryId: String(guji?.roastery_id), get: "pickup" }],
        email: "owen@example.com",
        name: "Owen Lee",
        address: null,
      },
    });
    await guest.call(pay, {
      params: { id: checkoutId },
      body: { cardToken: "card_of_owen", totalCents: bag.totalCents },
    });
    const { orders } = await guest.call(getCheckout, { params: { id: checkoutId } });
    const number = orders[0]?.number ?? "";
    await guest.call(keepGuestPhone, {
      params: { id: checkoutId },
      body: { platform: "android", token: PIXEL, liveToken: null },
    });
    await stage.given.until({ number, status: "ready" });
    await at("10:05");
    expect(says(PIXEL)).toBe("Ready at Blue Door");
    expect((await guest.call(getLockScreen, {})).cards).toMatchObject([{ number }]);
    // Somebody else knows nothing of it.
    expect((await (await stage.browser()).call(getLockScreen, {})).cards).toEqual([]);
    await guest.call(sayHere, { params: { number }, body: { what: "counter" } });
    await stage.settle();
    // Nothing in this shop can ring at the moment, so the phone does not say that it did.
    expect(says(PIXEL)).toBe("Say your name");
  });

  it("stays away from whoever does not want it, and leaves when a friend picks it up", async () => {
    const d = await dana();
    const wants = (on: boolean) =>
      d.browser.call(setPhoneTopic, { params: { topic: "lock_screen" }, body: { on } });
    const inTheApp = async () => (await d.browser.call(getLockScreen, {})).cards.map((c) => c.number);
    await wants(false);
    await at("09:30");
    const before = notices().sounds.length;
    await shelf(d.number);
    await at("10:05");
    expect(events()).toEqual([]);
    expect(await inTheApp()).toEqual([]);
    // The notice about it comes all the same.
    expect(notices().sounds).toHaveLength(before + 1);
    await wants(true);
    await stage.settle();
    expect(says(BEGINS)).toBe("Ready at Blue Door");
    await d.browser.call(keepLiveCard, { body: { key: await keyOf(d.browser), phone: IPHONE, token: CARD } });
    await stage.settle();

    // Switched off while it stands there: it goes at once and stays away, whatever happens at the shop. On again, and it is back.
    await wants(false);
    await stage.settle();
    expect(events().at(-1)).toBe(`end ${CARD}`);
    expect(await inTheApp()).toEqual([]);
    const sent = events().length;
    await stage.given.clock({ minutes: 20 });
    expect(events()).toHaveLength(sent);
    await wants(true);
    await stage.settle();
    expect(events().at(-1)).toBe(`begin ${BEGINS}`);
    await d.browser.call(keepLiveCard, { body: { key: await keyOf(d.browser), phone: IPHONE, token: CARD } });
    await d.browser.call(makeFriendLink, { params: d.params, body: {} });
    await stage.settle();
    expect(events().at(-1)).toBe(`end ${CARD}`);
  });

  it("two orders at one shop are one card", async () => {
    const d = await dana();
    const second = await stage.given.order({
      email: d.email,
      name: "Dana Kim",
      lines: [{ coffee: GUJI, quantity: 2 }],
    });
    await stage.given.until({ number: second.number, status: "roasted" });
    await at("09:30");
    const jamie = await shelf(d.number);
    await jamie.call(markReady, { params, body: { numbers: [second.number] } });
    await at("09:33");
    expect(events()).toEqual([`begin ${BEGINS}`]);
    expect(notices().card<LiveCard>(BEGINS)).toMatchObject({ number: d.number, now: { line: /^3 bags/ } });
  });
});
