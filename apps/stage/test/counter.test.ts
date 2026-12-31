import {
  addShopDevice,
  answerChoice,
  answerHere,
  askForShop,
  atCounter,
  cancelOrder,
  cannotMake,
  didTheyLetMeIn,
  endFriendLink,
  friendSays,
  getFriendPickup,
  getOrder,
  getPulse,
  getShopOrder,
  handOver,
  handOverMany,
  keepPhone,
  keepTeamPhone,
  listShopNotes,
  lookAtHere,
  makeFriendLink,
  markReady,
  reportProblem,
  sayGotIt,
  sayHere,
  sendTaps,
  setOffToday,
  setThisDevice,
  undoGotIt,
  undoHandOver,
} from "@eightblocks/contracts";
import { sql } from "kysely";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { adminUrl, type Browser, type StageForTest, startStage } from "./harness";

// Somebody at the counter (App C.1 to C.13, roasters 2.2, 2.14, 3.20 to 3.25), over HTTP and on a real database. Blue Door roasts on Tuesdays,
// and its bags are ready on Wednesday, April 21, 2027, from 10:00 am. It is open from 8:00 am until 3:00 pm.

const GUJI = "blue-door/ethiopia-guji-hambela";
const ESPRESSO = "blue-door/house-espresso";
const shop = "blue-door";
const params = { shop };
const TEN = "2027-04-21T10:12:00-05:00";

describe.skipIf(!adminUrl)("somebody is at the counter", () => {
  let stage: StageForTest;
  beforeEach(async () => {
    stage = await startStage();
  });
  afterEach(async () => {
    expect(stage.problems).toEqual([]);
    await stage.close();
  });
  const notices = () => stage.outside.notices;
  const phoneOf = async (b: Browser, token: string) =>
    b.call(keepTeamPhone, { body: { platform: "ios", token, timeZone: "America/Chicago" } });
  const on = (token: string) =>
    notices()
      .on(token)
      .map((n) => n.title);
  const pulse = (b: Browser, o: object = {}) => b.call(getPulse, { params, body: o });
  const awake = {
    battery: 80,
    isCharging: true,
    version: "1.0.0",
    canRing: true,
    soundGoesTo: null,
    isBehind: false,
  };

  /** Two bags of House Espresso that anybody can buy and take along. */
  const twoOnTheShelf = () =>
    stage.rows(sql`update product_variant v set ready_quantity = 2, ready_roasted_on = '2027-04-20'
      from product p where p.id = v.product_id and p.slug = 'house-espresso' and v.size_label = '12 oz'`);

  /** An iPad that nobody knows, let in by Ana. */
  const tablet = async (): Promise<Browser> => {
    const ipad = stage.browser();
    const secret = `a-long-word-that-this-ipad-has-made-up-${Math.random()}`;
    const { id, code } = await ipad.call(askForShop, {
      body: { kind: "tablet", platform: "ios", model: "iPad", secret },
    });
    expect(await ipad.call(didTheyLetMeIn, { params: { id }, body: { secret } })).toEqual({ state: "waits" });
    const ana = await stage.team("ana");
    await ana.call(addShopDevice, { params, body: { code } });
    expect(await ipad.call(didTheyLetMeIn, { params: { id }, body: { secret } })).toEqual({ state: "added" });
    const answer = await ipad.raw({ method: "POST", url: "/v1/auth/sign-in/device", body: { id, secret } });
    expect(answer.statusCode).toBe(200);
    return ipad;
  };
  /** Dana has a bag on the shelf, and it is Wednesday, 10:12 am. */
  const ready = async (o: { coffee?: string } = {}) => {
    const dana = await stage.customer();
    const { number } = await stage.given.order({
      email: dana.email,
      name: "Dana Kim",
      lines: [{ coffee: o.coffee ?? GUJI }],
    });
    await stage.given.until({ number, status: "ready" });
    await stage.given.clock({ to: TEN });
    return { ...dana, number, params: { number } };
  };

  it("rings on the tablet, the first tap ends it, and handing over ends it for good", async () => {
    const dana = await ready();
    const ipad = await tablet();
    await ipad.call(setThisDevice, { params, body: { place: "counter" } });
    await pulse(ipad, { tablet: awake });
    const jamie = await stage.team("jamie");
    await phoneOf(jamie, "phone-of-jamie");

    expect(await dana.browser.call(lookAtHere, { params: dana.params })).toMatchObject({
      state: "quiet",
      rings: true,
      isOpen: true,
      left: 3,
    });
    expect(
      await dana.browser.call(sayHere, { params: dana.params, body: { what: "counter" } }),
    ).toMatchObject({
      state: "told",
      left: 2,
    });
    await stage.settle();
    const seen = await pulse(ipad, { tablet: awake });
    expect(seen.here).toMatchObject([
      {
        kind: "counter",
        name: "Dana K.",
        seen: false,
        orders: [
          { number: dana.number, coffees: [{ name: "Ethiopia Guji Hambela", quantity: 1 }], stopped: false },
        ],
      },
    ]);
    // The tablet rings first. The phones are quiet for a minute.
    expect(on("phone-of-jamie")).toEqual([]);

    // Pressed twice: once is enough.
    expect((await dana.browser.call(sayHere, { params: dana.params, body: { what: "counter" } })).left).toBe(
      2,
    );
    const [person] = seen.here;
    await ipad.call(answerHere, { params: { shop, id: person?.id ?? "" }, body: { answer: "one_minute" } });
    expect(await dana.browser.call(lookAtHere, { params: dana.params })).toMatchObject({ state: "seen" });
    expect((await pulse(ipad, { tablet: awake })).here[0]?.seen).toBe(true);
    // Somebody has tapped, so no phone rings after the minute, either.
    await stage.given.clock({ minutes: 2 });
    expect(on("phone-of-jamie")).toEqual([]);

    await ipad.call(handOver, { params: { shop, number: dana.number }, body: { proof: "name" } });
    expect((await pulse(ipad, { tablet: awake })).here).toEqual([]);
    expect(await dana.browser.call(lookAtHere, { params: dana.params })).toMatchObject({ state: "done" });
    const order = await jamie.call(getShopOrder, { params: { shop, number: dana.number } });
    expect(order.history.at(-1)).toMatchObject({ what: "handed_over", by: "Counter" });
    expect(await stage.rows(sql`select rings, answered, silent from arrival_day`)).toEqual([
      { rings: 1, answered: 1, silent: 0 },
    ]);
  });

  it("rings on the phones where no tablet is, twice, and leaves them when somebody has answered", async () => {
    const dana = await ready();
    const [jamie, ana] = [await stage.team("jamie"), await stage.team("ana")];
    await phoneOf(jamie, "phone-of-jamie");
    await phoneOf(ana, "phone-of-ana");
    // Jamie has the app open in the shop today, and Ana is at home.
    await pulse(jamie);
    await dana.browser.call(sayHere, { params: dana.params, body: { what: "counter" } });
    await stage.settle();
    expect(notices().on("phone-of-jamie")).toMatchObject([
      {
        app: "roaster",
        kind: "here",
        title: "Dana K. is at the counter",
        body: "Guji Hambela, 12 oz, whole bean. Paid.",
        urgent: true,
        sound: "rings",
      },
    ]);
    expect(on("phone-of-ana")).toEqual([]);
    // Nobody has answered: the second time it goes to everybody who has not said "Off today".
    await stage.given.clock({ minutes: 1 });
    expect(on("phone-of-ana")).toEqual(["Dana K. is at the counter"]);
    const id = (await pulse(jamie)).here[0]?.id ?? "";
    await ana.call(answerHere, { params: { shop, id }, body: { answer: "one_minute" } });
    await stage.settle();
    expect(on("phone-of-jamie")).toEqual([]);
    expect(notices().takenBack.map((t) => [t.token, t.title])).toContainEqual([
      "phone-of-jamie",
      "Ana has it",
    ]);
    // It is no news anymore, and it stands in the list of what happened.
    const { notes } = await jamie.call(listShopNotes, { params });
    expect(notes).toMatchObject([{ title: "Dana K. is at the counter", isOver: true, on: "2027-04-21" }]);
  });

  it("says 'Say your name' when nobody can hear it, or when nobody comes", async () => {
    const dana = await ready();
    expect(
      await dana.browser.call(sayHere, { params: dana.params, body: { what: "counter" } }),
    ).toMatchObject({
      state: "say_name",
    });
    const jamie = await stage.team("jamie");
    await phoneOf(jamie, "phone-of-jamie");
    await jamie.call(setOffToday, { params, body: { off: true } });
    await stage.given.clock({ minutes: 4 });
    expect(
      await dana.browser.call(sayHere, { params: dana.params, body: { what: "counter" } }),
    ).toMatchObject({
      state: "say_name",
    });
    await jamie.call(setOffToday, { params, body: { off: false } });
    await stage.given.clock({ minutes: 4 });
    expect(
      await dana.browser.call(sayHere, { params: dana.params, body: { what: "counter" } }),
    ).toMatchObject({
      state: "told",
      left: 0,
    });
    await stage.given.clock({ minutes: 4 });
    expect(await dana.browser.call(lookAtHere, { params: dana.params })).toMatchObject({ state: "say_name" });
    // Three times in an hour, and then it stays quiet.
    const before = notices().sounds.length;
    await dana.browser.call(sayHere, { params: dana.params, body: { what: "counter" } });
    await stage.settle();
    expect(notices().sounds.length).toBe(before);
    // After twenty minutes the line is gone from every screen.
    await stage.given.clock({ minutes: 21 });
    expect((await pulse(jamie)).here).toEqual([]);
    expect(await dana.browser.call(lookAtHere, { params: dana.params })).toMatchObject({ state: "quiet" });
  });

  it("“I am not there yet” ends the ring, and nobody looks for them", async () => {
    const dana = await ready();
    const ipad = await tablet();
    await ipad.call(setThisDevice, { params, body: { place: "counter" } });
    await pulse(ipad, { tablet: awake });
    const hears = async () => (await pulse(ipad, { tablet: awake })).here;
    await dana.browser.call(sayHere, { params: dana.params, body: { what: "counter" } });
    expect(await hears()).toHaveLength(1);
    expect(
      await dana.browser.call(sayHere, { params: dana.params, body: { what: "not_yet" } }),
    ).toMatchObject({ state: "quiet", left: 2 });
    expect(await hears()).toEqual([]);
    // At the counter it rings again.
    expect(
      await dana.browser.call(sayHere, { params: dana.params, body: { what: "counter" } }),
    ).toMatchObject({ state: "told", left: 1 });
  });

  it("one person with two orders rings once, and one tap hands over both", async () => {
    const dana = await ready();
    await twoOnTheShelf();
    const { number: second } = await stage.given.order({
      email: dana.email,
      name: "Dana Kim",
      lines: [{ coffee: ESPRESSO, from: "shelf" }],
    });
    const jamie = await stage.team("jamie");
    const here = await dana.browser.call(sayHere, { params: { number: second }, body: { what: "counter" } });
    expect(here.together).toEqual([dana.number]);
    const [person] = (await pulse(jamie)).here;
    expect(person?.orders.map((o) => o.number).sort()).toEqual([dana.number, second].sort());
    await jamie.call(handOverMany, { params, body: { numbers: [dana.number, second], proof: "name" } });
    expect((await pulse(jamie)).here).toEqual([]);
    for (const number of [dana.number, second])
      expect((await dana.browser.call(getOrder, { params: { number } })).status).toBe("fulfilled");
  });

  it("wants the code each time: the one of one bag is enough for all bags of this person, and for nobody else's", async () => {
    const dana = await ready();
    await twoOnTheShelf();
    const [second, sam] = [
      await stage.given.order({
        email: dana.email,
        name: "Dana Kim",
        lines: [{ coffee: ESPRESSO, from: "shelf" }],
      }),
      await stage.given.order({
        email: "sam@example.com",
        name: "Sam Ortiz",
        lines: [{ coffee: ESPRESSO, from: "shelf" }],
      }),
    ];
    await stage.given.change({ table: "roastery", where: { slug: shop }, set: { pickup_proof: "code" } });
    const jamie = await stage.team("jamie");
    const both = [dana.number, second.number];
    const give = (numbers: readonly string[], code?: string) =>
      jamie.ask(handOverMany, {
        params,
        body: { numbers: [...numbers], proof: code ? "code" : "name", ...(code ? { code } : {}) },
      });
    const { pickup } = await dana.browser.call(getOrder, { params: { number: second.number } });
    const code = pickup?.code ?? "";
    expect((await give(both)).code).toBe("code_wrong");
    expect((await give([...both, sam.number], code)).code).toBe("code_wrong");
    expect((await give(both, code)).status).toBe(200);
    for (const number of both) {
      const order = await jamie.call(getShopOrder, { params: { shop, number } });
      expect(order.history.at(-1)).toMatchObject({ what: "handed_over", proof: "code" });
    }
    expect((await jamie.call(getShopOrder, { params: { shop, number: sam.number } })).status).toBe("placed");
  });

  it("'Not here yet' brings the button back, and 'I have my coffee' can be taken back", async () => {
    const dana = await ready();
    await dana.browser.call(keepPhone, {
      body: { platform: "ios", token: "the-address-of-the-phone-of-dana" },
    });
    const jamie = await stage.team("jamie");
    await dana.browser.call(sayHere, { params: dana.params, body: { what: "counter" } });
    const id = (await pulse(jamie)).here[0]?.id ?? "";
    await jamie.call(answerHere, { params: { shop, id }, body: { answer: "not_here" } });
    await stage.settle();
    expect(on("the-address-of-the-phone-of-dana")).toContain("They looked for you");
    expect(await dana.browser.call(lookAtHere, { params: dana.params })).toMatchObject({ state: "not_here" });

    expect(await dana.browser.call(sayGotIt, { params: dana.params })).toEqual({ numbers: [dana.number] });
    expect((await dana.browser.call(getOrder, { params: dana.params })).status).toBe("fulfilled");
    const order = await jamie.call(getShopOrder, { params: { shop, number: dana.number } });
    expect(order.history.at(-1)).toMatchObject({ what: "got_it", by: "customer" });
    await dana.browser.call(undoGotIt, { params: dana.params });
    expect((await dana.browser.call(getOrder, { params: dana.params })).status).toBe("ready");
    await dana.browser.call(sayGotIt, { params: dana.params });
    await stage.given.clock({ minutes: 11 });
    expect((await dana.browser.ask(undoGotIt, { params: dana.params })).code).toBe("too_late");
  });

  it("rings when somebody stands at a closed door, and everybody there reads when it opens", async () => {
    const dana = await ready();
    await dana.browser.call(keepPhone, {
      body: { platform: "ios", token: "the-address-of-the-phone-of-dana" },
    });
    const [ana, jamie] = [await stage.team("ana"), await stage.team("jamie")];
    await phoneOf(ana, "phone-of-ana");
    await phoneOf(jamie, "phone-of-jamie");
    await dana.browser.call(reportProblem, {
      params: dana.params,
      body: { kind: "shop_closed", items: [], answers: {}, wants: null, text: null, photo: null },
    } as never);
    await stage.settle();
    expect(notices().on("phone-of-ana")).toMatchObject([
      {
        kind: "closed_door",
        title: "Dana K. stands at your door",
        body: "Your hours say that you opened at 8:00 am.",
      },
    ]);
    expect(on("phone-of-jamie")).toEqual([]);
    const id = (await pulse(ana)).here[0]?.id ?? "";
    await ana.call(answerHere, { params: { shop, id }, body: { answer: "opens_soon" } });
    await stage.settle();
    expect(on("the-address-of-the-phone-of-dana")).toContain("Blue Door opens in 5 minutes");
    expect(await dana.browser.call(lookAtHere, { params: dana.params })).toMatchObject({
      state: "opens_soon",
    });
  });

  it.each(["pick_up", "ship", "refund"] as const)(
    "whoever stands at a closed door and chooses “%s” is not there anymore",
    async (option) => {
      const dana = await ready();
      const ana = await stage.team("ana");
      await phoneOf(ana, "phone-of-ana");
      await dana.browser.call(reportProblem, {
        params: dana.params,
        body: { kind: "shop_closed", items: [], answers: {}, wants: null, text: null, photo: null },
      } as never);
      await stage.settle();
      expect((await pulse(ana)).here).toMatchObject([{ kind: "door" }]);
      const address = { recipient: "Dana Kim", street: "12 Elm St", city: "Chicago", region: "IL" };
      await dana.browser.call(answerChoice, {
        params: dana.params,
        body: { option, ...(option === "ship" ? { address: { ...address, postalCode: "60647" } } : {}) },
      } as never);
      await stage.settle();
      expect((await pulse(ana)).here).toEqual([]);
      // Nobody runs to the door for nothing.
      expect(on("phone-of-ana")).not.toContain("Dana K. stands at your door");
      expect(notices().takenBack.map((n) => [n.token, n.title])).toContainEqual([
        "phone-of-ana",
        "It is done",
      ]);
      expect(await dana.browser.call(lookAtHere, { params: dana.params })).toMatchObject({ state: "quiet" });
    },
  );

  it("whoever does the taxes hears that something is new, and not who stands there", async () => {
    await stage.given.clock({ to: TEN });
    await twoOnTheShelf();
    const dana = await stage.customer();
    const { number } = await stage.given.order({
      email: dana.email,
      name: "Dana Kim",
      lines: [{ coffee: ESPRESSO, from: "shelf" }],
    });
    await stage.given.change({
      table: "roastery_member",
      where: { role: "manager" },
      set: { role: "accountant" },
    });
    const mia = await stage.team("mia");
    await phoneOf(mia, "phone-of-the-accountant");
    const before = await pulse(mia);
    await dana.browser.call(sayHere, { params: { number }, body: { what: "counter" } });
    await stage.settle();
    expect((await pulse(await stage.team("jamie"))).here).toHaveLength(1);
    const after = await pulse(mia);
    expect(after).toMatchObject({ here: [], toSetAside: [], itsMe: null, device: null, isOpen: true });
    expect(after.stamp).not.toBe(before.stamp);
    // Somebody stops the coffee, and the phones of the team ring. Not those in an office in another town.
    await phoneOf(await stage.team("jamie"), "phone-of-jamie");
    await stage.given.stopBatch({
      shop,
      coffee: "house-espresso",
      roastedOn: "2027-04-20",
      kind: "safety",
      message: "Please do not drink it.",
    });
    expect(on("phone-of-jamie").join()).toContain("Do not hand over");
    expect(on("phone-of-the-accountant")).toEqual([]);
    expect((await mia.call(listShopNotes, { params })).notes).toEqual([]);
  });

  it("whoever cancels a ready bag while they stand there is not looked for anymore", async () => {
    await stage.given.clock({ to: TEN });
    await twoOnTheShelf();
    const dana = await stage.customer();
    const { number } = await stage.given.order({
      email: dana.email,
      name: "Dana Kim",
      lines: [{ coffee: ESPRESSO, from: "shelf" }],
    });
    const jamie = await stage.team("jamie");
    await phoneOf(jamie, "phone-of-jamie");
    await jamie.call(getPulse, { params, body: {} });
    await dana.browser.call(sayHere, { params: { number }, body: { what: "counter" } });
    await stage.settle();
    expect(on("phone-of-jamie")).toContain("Dana K. is at the counter");
    expect((await pulse(jamie)).here).toHaveLength(1);
    await dana.browser.call(cancelOrder, { params: { number } });
    expect((await pulse(jamie)).here).toEqual([]);
    await stage.given.clock({ minutes: 1 });
    expect(on("phone-of-jamie")).not.toContain("Dana K. is at the counter");
  });

  it("a friend picks it up with a link, and it leads nowhere afterwards", async () => {
    const dana = await ready();
    const jamie = await stage.team("jamie");
    const { url } = await dana.browser.call(makeFriendLink, {
      params: dana.params,
      body: { email: "min@example.com" },
    });
    await stage.settle();
    expect(await stage.mailsTo("min@example.com")).toEqual(["friend_picks_up"]);
    const token = url.split("/").at(-1) ?? "";
    const friend = stage.browser();
    const page = await friend.call(getFriendPickup, { params: { token } });
    expect(page).toMatchObject({
      state: "ready",
      pickup: {
        from: "Dana",
        name: "Dana Kim",
        coffees: [{ name: "Ethiopia Guji Hambela" }],
        here: { state: "quiet" },
      },
    });
    expect(JSON.stringify(page)).not.toMatch(/22\.00|2200|dana@/);
    await friend.call(friendSays, { params: { token }, body: { what: "counter" } });
    const [person] = (await pulse(jamie)).here;
    expect(person?.orders.map((o) => o.number)).toEqual([dana.number]);
    await jamie.call(handOver, { params: { shop, number: dana.number }, body: { proof: "name" } });
    expect((await pulse(jamie)).here).toEqual([]);
    expect(await friend.call(getFriendPickup, { params: { token } })).toEqual({
      state: "picked_up",
      pickup: null,
    });
    await stage.given.clock({ days: 2 });
    expect(await friend.call(getFriendPickup, { params: { token } })).toEqual({
      state: "over",
      pickup: null,
    });
  });

  it("the wrong name, or forgotten on the table: the link of the friend works again, unless the customer has ended it", async () => {
    const dana = await ready();
    const jamie = await stage.team("jamie");
    const link = async () =>
      (await dana.browser.call(makeFriendLink, { params: dana.params, body: {} })).url.split("/").at(-1) ??
      "";
    const token = await link();
    const state = async () => (await stage.browser().call(getFriendPickup, { params: { token } })).state;
    const at = { params: { shop, number: dana.number } };
    const give = () => jamie.call(handOver, { ...at, body: { proof: "name" } });
    await give();
    expect(await state()).toBe("picked_up");
    await jamie.call(undoHandOver, at);
    expect(await state()).toBe("ready");
    await give();
    await stage.given.clock({ minutes: 5 });
    await jamie.call(atCounter, { ...at, body: { what: "still_here", because: "forgot" } });
    expect(await state()).toBe("ready");
    expect((await dana.browser.call(getOrder, { params: dana.params })).friend).not.toBeNull();

    await dana.browser.call(endFriendLink, { params: dana.params });
    await stage.given.clock({ minutes: 1 });
    await give();
    await jamie.call(undoHandOver, at);
    expect(await state()).toBe("over");
  });

  it("a friend is not sent there for a bag that nobody can make", async () => {
    const dana = await stage.customer();
    const { number } = await stage.given.order({
      email: dana.email,
      name: "Dana Kim",
      lines: [{ coffee: GUJI }, { coffee: "blue-door/rwanda-nyamasheke" }],
    });
    const { url } = await dana.browser.call(makeFriendLink, { params: { number }, body: {} });
    const token = url.split("/").at(-1) ?? "";
    const look = () => stage.browser().call(getFriendPickup, { params: { token } });
    const { items } = await dana.browser.call(getOrder, { params: { number } });
    const rwanda = items.find((i) => i.name.includes("Rwanda"));
    const jamie = await stage.team("jamie");
    // One of the two: they come for the other one.
    await jamie.call(cannotMake, {
      params: { shop, number },
      body: { items: [rwanda?.id ?? ""], reason: "green_late" },
    });
    const one = await look();
    expect(one.state).toBe("waits");
    expect(one.pickup?.coffees.map((x) => x.name)).toEqual(["Ethiopia Guji Hambela"]);
    await dana.browser.call(answerChoice, { params: { number }, body: { option: "refund" } });
    await stage.given.cannotMake({ number });
    expect((await look()).state).toBe("asks");
    await dana.browser.call(answerChoice, { params: { number }, body: { option: "next_roast" } });
    expect((await look()).state).toBe("waits");
  });

  it("the customer ends the link of a friend, and a new one takes its place", async () => {
    const dana = await ready();
    const friend = stage.browser();
    const link = async () =>
      (await dana.browser.call(makeFriendLink, { params: dana.params, body: {} })).url.split("/").at(-1) ??
      "";
    const [first, second] = [await link(), await link()];
    expect((await friend.call(getFriendPickup, { params: { token: first } })).state).toBe("over");
    expect((await friend.call(getFriendPickup, { params: { token: second } })).state).toBe("ready");
    await dana.browser.call(endFriendLink, { params: dana.params });
    expect((await friend.call(getFriendPickup, { params: { token: second } })).state).toBe("over");
    expect(
      (await friend.ask(friendSays, { params: { token: second }, body: { what: "counter" } })).status,
    ).toBe(404);
  });

  it("on the shelf waits two minutes, and until seven in the morning", async () => {
    const dana = await stage.customer();
    const { number } = await stage.given.order({
      email: dana.email,
      name: "Dana Kim",
      lines: [{ coffee: GUJI }],
    });
    await stage.given.until({ number, status: "roasted" });
    await stage.given.clock({ to: "2027-04-21T06:50:00-05:00" });
    const jamie = await stage.team("jamie");
    const heard = async () => (await stage.mailsTo(dana.email)).filter((m) => m === "ready").length;
    await jamie.call(markReady, { params, body: { numbers: [number] } });
    await stage.given.clock({ minutes: 1 });
    /** The app sends it as a tap. */
    const undo = async () => {
      const tap = { id: crypto.randomUUID(), ago: 0, what: "undo_ready" as const, numbers: [number] };
      return (await jamie.call(sendTaps, { params, body: { taps: [tap] } })).taps[0];
    };
    expect(await undo()).toMatchObject({ state: "done" });
    expect((await dana.browser.call(getOrder, { params: { number } })).status).toBe("roasted");
    await jamie.call(markReady, { params, body: { numbers: [number] } });
    await stage.given.clock({ minutes: 5 });
    expect(await heard()).toBe(0);
    expect(await undo()).toMatchObject({ state: "no", code: "too_late" });
    await stage.given.clock({ to: "2027-04-21T07:00:30-05:00" });
    expect(await heard()).toBe(1);
  });

  it("another bag, none left, and one that lay on the table", async () => {
    const dana = await ready();
    const jamie = await stage.team("jamie");
    const at = { shop, number: dana.number };
    await jamie.call(atCounter, {
      params: at,
      body: { what: "another_bag", item: null, because: "torn", fromReady: false },
    });
    await jamie.call(handOver, { params: at, body: { proof: "name" } });
    await stage.given.clock({ minutes: 30 });
    await jamie.call(atCounter, { params: at, body: { what: "still_here", because: "forgot" } });
    await stage.settle();
    expect(await dana.browser.call(getOrder, { params: dana.params })).toMatchObject({ status: "ready" });
    expect((await stage.given.mails({ to: dana.email }))[0]).toMatchObject({ template: "ready" });
    expect((await stage.given.mails({ to: dana.email }))[0]?.text).toContain("You left your bag there");
    await jamie.call(atCounter, {
      params: at,
      body: { what: "none_left", item: null, because: "not_found" },
    });
    await stage.settle();
    const order = await jamie.call(getShopOrder, { params: at });
    expect(order.asks).toMatchObject({ kind: "cannot_make", chosen: null });
    const ana = await stage.team("ana");
    expect((await ana.call(listShopNotes, { params })).notes.map((n) => n.title)).toEqual(
      expect.arrayContaining(["There is no Guji Hambela left for Dana", "Jamie gave Dana another bag"]),
    );
  });

  it("a batch was stopped, and then nobody finds the bag: there is one question, and one answer", async () => {
    const dana = await ready();
    const jamie = await stage.team("jamie");
    await stage.given.stopBatch({
      shop,
      coffee: "ethiopia-guji-hambela",
      roastedOn: "2027-04-20",
      kind: "quality",
      message: "This batch did not turn out right.",
    });
    await jamie.call(atCounter, {
      params: { shop, number: dana.number },
      body: { what: "none_left", item: null, because: "not_found" },
    });
    await stage.settle();
    // Nobody answers. The money goes back once, and the job of the stopped batch has nothing left to do.
    await stage.given.clock({ days: 12 });
    const order = await dana.browser.call(getOrder, { params: dana.params });
    expect(order.status).toBe("refunded");
    expect(order.refunds.reduce((n, r) => n + r.amountCents, 0)).toBe(order.money.totalCents);
  });
});
