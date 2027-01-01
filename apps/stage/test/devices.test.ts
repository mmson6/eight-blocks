import {
  addShopDevice,
  answerItsMe,
  answerLetter,
  askForShop,
  askItsMe,
  askItsMeByEmail,
  didTheySayYes,
  endItsMe,
  getPhoneAlerts,
  getPulse,
  getToday,
  getWork,
  keepTeamPhone,
  letItRing,
  listLetters,
  listShopDevices,
  listShopNotes,
  listShopTalks,
  listTalks,
  pauseShop,
  reopenBatch,
  sayHere,
  setPhoneAlerts,
  setThisDevice,
  setVacation,
  signOutDevice,
  typeItsMe,
  whoAmI,
  whoIsOnShift,
  writeToCustomer,
  writeToUs,
} from "@eightblocks/contracts";
import { sql } from "kysely";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { adminUrl, type Browser, type StageForTest, startStage } from "./harness";

// Tablets and phones that belong to a shop, "It is me", and what the phones of a team show (roasters 8.7, 8.10, 12.1 to 12.17), over HTTP and on
// a real database. Today is Thursday, April 15, 2027, and Blue Door is open from 8:00 am until 3:00 pm.

const shop = "blue-door";
const params = { shop };
const GUJI = "blue-door/ethiopia-guji-hambela";

describe.skipIf(!adminUrl)("the devices of a shop", () => {
  let stage: StageForTest;
  beforeEach(async () => {
    stage = await startStage();
  });
  afterEach(async () => {
    expect(stage.problems).toEqual([]);
    await stage.close();
  });
  const on = (token: string) => stage.outside.notices.on(token).map((n) => n.title);
  const phoneOf = async (b: Browser, token: string) =>
    b.call(keepTeamPhone, { body: { platform: "android", token, timeZone: "America/Chicago" } });
  const awake = {
    battery: 80,
    isCharging: true,
    version: "1.0.0",
    canRing: true,
    soundGoesTo: null,
    isBehind: false,
  };
  const pulse = (b: Browser, o: object = {}) => b.call(getPulse, { params, body: o });
  const tablet = async (
    o: { model?: string; by?: "ana" | "mia" } = {},
  ): Promise<{ ipad: Browser; id: string }> => {
    const ipad = stage.browser();
    const secret = `a-long-word-that-this-tablet-has-made-up-${Math.random()}`;
    const asked = await ipad.call(askForShop, {
      body: { kind: "tablet", platform: "ios", model: o.model ?? "iPad", secret },
    });
    const by = await stage.team(o.by ?? "ana");
    await by.call(addShopDevice, { params, body: { code: asked.code } });
    const { statusCode } = await ipad.raw({
      method: "POST",
      url: "/v1/auth/sign-in/device",
      body: { id: asked.id, secret },
    });
    expect(statusCode).toBe(200);
    return { ipad, id: asked.id };
  };

  it("is let in with a code, works as staff, and is signed out from afar", async () => {
    const [ana, jamie] = [await stage.team("ana"), await stage.team("jamie")];
    const { ipad, id } = await tablet();
    expect(await ipad.call(getWork, { params })).toMatchObject({ role: "staff", name: "Blue Door Roasters" });
    // Its place is asked once. Two at the same place have a number.
    await ipad.call(setThisDevice, { params, body: { place: "counter" } });
    const second = await tablet({ by: "mia" });
    await second.ipad.call(setThisDevice, { params, body: { place: "counter" } });
    const third = await tablet({ model: "Galaxy Tab A9" });
    await third.ipad.call(setThisDevice, { params, body: { place: "packing", staysOn: false } });
    await pulse(ipad, { tablet: { ...awake, battery: 41, soundGoesTo: "Kitchen speaker" } });
    const { devices } = await ana.call(listShopDevices, { params });
    expect(devices).toMatchObject([
      {
        name: "Counter",
        whenHere: "until_tap",
        battery: 41,
        soundGoesTo: "Kitchen speaker",
        version: "1.0.0",
      },
      { name: "Counter 2", whenHere: "until_tap", seenAt: null },
      { name: "Packing table", model: "Galaxy Tab A9", whenHere: "show", staysOn: false },
    ]);
    // It is on the team, and nobody of the team. Staff do not even see the list.
    expect((await jamie.ask(listShopDevices, { params })).code).toBe("not_yours");
    expect((await ipad.ask(listShopDevices, { params })).code).toBe("its_me_needed");
    await ana.call(letItRing, { params: { shop, id } });
    expect((await pulse(ipad, { tablet: awake })).device?.ringAskedAt).not.toBeNull();

    expect((await ipad.call(whoAmI, {})).me?.shops.map((s) => s.slug)).toEqual([shop]);

    await ana.call(signOutDevice, { params: { shop, id } });
    expect((await ipad.ask(getToday, { params })).status).toBe(404);
    expect((await ipad.call(whoAmI, {})).me).toBeNull();
    expect((await ana.call(listShopDevices, { params })).devices).toHaveLength(2);
    // After three days nothing of it is left but a name in the history.
    await stage.given.clock({ days: 4 });
    expect(await stage.rows(sql`select id from auth_session where user_id = ${`device-${id}`}`)).toEqual([]);
    expect((await ipad.ask(getToday, { params })).code).toBe("sign_in");
  });

  it("a code works for ten minutes, once, and only for whoever leads the shop", async () => {
    const ipad = stage.browser();
    const secret = "a-long-word-that-this-tablet-has-made-up";
    const ask = () =>
      ipad.call(askForShop, { body: { kind: "phone", platform: "android", model: "Pixel", secret } });
    const { code } = await ask();
    const [jamie, ana, theo] = [await stage.team("jamie"), await stage.team("ana"), await stage.team("theo")];
    expect((await jamie.ask(addShopDevice, { params, body: { code } })).code).toBe("not_yours");
    await stage.given.clock({ minutes: 11 });
    expect((await ana.ask(addShopDevice, { params, body: { code } })).code).toBe("code_ended");
    const again = await ask();
    await ana.call(addShopDevice, { params, body: { code: again.code } });
    // The second tap on "Yes" is no mistake, and another shop cannot have it.
    await ana.call(addShopDevice, { params, body: { code: again.code } });
    expect(
      (await theo.ask(addShopDevice, { params: { shop: "cedar-and-sons" }, body: { code: again.code } }))
        .code,
    ).toBe("code_ended");
    // With another word nobody gets in.
    const { statusCode } = await ipad.raw({
      method: "POST",
      url: "/v1/auth/sign-in/device",
      body: { id: again.id, secret: `${secret}!` },
    });
    expect(statusCode).toBe(400);
  });

  it("shows more for ten minutes after a yes on somebody's own phone", async () => {
    const { ipad } = await tablet();
    await ipad.call(setThisDevice, { params, body: { place: "counter" } });
    const ana = await stage.team("ana");
    await phoneOf(ana, "phone-of-ana");
    const { number } = await stage.given.order({
      email: "dana@example.com",
      name: "Dana Kim",
      lines: [{ coffee: GUJI }],
    });
    const write = () =>
      ipad.ask(writeToCustomer, { params: { shop, number }, body: { body: "It is ready early." } });
    expect((await write()).code).toBe("its_me_needed");
    // Nor does a roast that somebody has stopped go on sale again without a name.
    const fine = { params: { shop, id: "00000000-0000-4000-8000-000000000000" } };
    expect((await ipad.ask(reopenBatch, fine)).code).toBe("its_me_needed");

    const people = await ipad.call(whoIsOnShift, { params });
    expect(people.map((p) => p.name)).toEqual(["Ana", "Mia"]);
    const person = people[0]?.id ?? "";
    const { id } = await ipad.call(askItsMe, { params, body: { person } });
    await stage.settle();
    expect(stage.outside.notices.on("phone-of-ana")).toMatchObject([
      {
        kind: "its_me",
        title: "Is it you, at the counter?",
        body: "The iPad will show numbers for ten minutes.",
        urgent: true,
        data: { ask: id },
      },
    ]);
    expect((await pulse(ana)).itsMe).toMatchObject({ id, device: "Counter" });
    const said = async () => (await ipad.call(didTheySayYes, { params: { shop, id } })).said;
    expect(await said()).toBe("nothing");
    await ana.call(answerItsMe, { params: { id }, body: { isMe: true } });
    expect(await said()).toBe("yes");
    expect((await pulse(ipad, { tablet: awake })).device?.acts).toMatchObject({ name: "Ana" });
    expect(await ipad.call(getWork, { params })).toMatchObject({ role: "owner" });
    expect((await write()).status).toBe(200);
    await stage.given.clock({ minutes: 11 });
    expect(await ipad.call(getWork, { params })).toMatchObject({ role: "staff" });
    expect((await write()).code).toBe("its_me_needed");
    expect((await pulse(ipad, { tablet: awake })).device?.acts).toBeNull();
    // It is not in the list of what happened: only Ana has to know.
    expect((await ana.call(listShopNotes, { params })).notes.map((n) => n.kind)).not.toContain("its_me");
  });

  it("asks us something, and everybody who works there reads the answer", async () => {
    const [{ ipad }, ana, jamie] = [await tablet(), await stage.team("ana"), await stage.team("jamie")];
    await phoneOf(ana, "phone-of-ana");
    await ipad.call(writeToUs, { body: { body: "Which labels fit the printer?", shop } });
    await jamie.call(writeToUs, { body: { body: "How do I change my email?", shop } });
    const us = await stage.us("jamie");
    const { letters } = await us.call(listLetters, { query: {} });
    const id = letters.find((l) => l.says.startsWith("Which labels"))?.id ?? "";
    await stage.given.clock({ minutes: 20 });
    await us.call(answerLetter, { params: { id }, body: { body: "Those of 2 by 4 inches.", from: null } });
    await stage.settle();
    const talks = async (who: Browser) =>
      (await who.call(listShopTalks, { params })).talks.map((t) => t.lines.map((l) => l.body));
    const answered = ["Which labels fit the printer?", "Those of 2 by 4 inches."];
    expect(await talks(ipad)).toEqual([answered]);
    // What Jamie has asked with an own phone is nobody else's business.
    expect(await talks(ana)).toEqual([answered]);
    expect(await talks(jamie)).toEqual([answered, ["How do I change my email?"]]);
    expect(on("phone-of-ana")).toContain("We answered your question");
    // Ana goes on where the tablet began.
    await ana.call(writeToUs, { body: { body: "Thank you!", shop, talkId: id } });
    expect((await talks(ipad))[0]).toEqual([...answered, "Thank you!"]);
    // A tablet has no conversations of its own as a customer, and an address where no letter arrives.
    expect((await ipad.ask(listTalks, {})).code).toBe("not_yours");
    expect((await stage.given.mails({})).map((m) => m.to).filter((to) => to.startsWith("device-"))).toEqual(
      [],
    );
    const theo = await stage.team("theo");
    expect((await theo.ask(listShopTalks, { params })).code).toBe("not_found");
  });

  it("hears a no as well, and does not wait for ever", async () => {
    const { ipad } = await tablet();
    const mia = await stage.team("mia");
    const person = (await ipad.call(whoIsOnShift, { params })).find((p) => p.name === "Mia")?.id ?? "";
    const first = await ipad.call(askItsMe, { params, body: { person } });
    await mia.call(answerItsMe, { params: { id: first.id }, body: { isMe: false } });
    const said = async (id: string) => (await ipad.call(didTheySayYes, { params: { shop, id } })).said;
    expect(await said(first.id)).toBe("no");
    expect(await ipad.call(getWork, { params })).toMatchObject({ role: "staff" });
    const second = await ipad.call(askItsMe, { params, body: { person } });
    await stage.given.clock({ minutes: 11 });
    expect(await said(second.id)).toBe("too_late");
  });

  it("asks by email when the phone is not there, and not more than three times", async () => {
    const { ipad } = await tablet();
    const [person] = await ipad.call(whoIsOnShift, { params });
    const ask = () => ipad.ask(askItsMe, { params, body: { person: person?.id ?? "" } });
    const { id } = (await ask()).body;
    await ipad.call(askItsMeByEmail, { params: { shop, id } });
    await stage.settle();
    const [mail] = await stage.given.mails({ to: "ana@bluedoorroasters.example" });
    expect(mail).toMatchObject({ template: "is_it_you_code" });
    const code =
      /\b(\d{3}) ?(\d{3})\b/
        .exec(mail?.text ?? "")
        ?.slice(1)
        .join("") ?? "";
    const wrong = code === "000000" ? "111111" : "000000";
    expect((await ipad.ask(typeItsMe, { params: { shop, id }, body: { code: wrong } })).code).toBe(
      "code_wrong",
    );
    await ipad.call(typeItsMe, { params: { shop, id }, body: { code } });
    expect((await ipad.call(getWork, { params })).role).toBe("owner");
    await ipad.call(endItsMe, { params });
    expect((await ipad.call(getWork, { params })).role).toBe("staff");
    const second = await ask();
    expect(second.status).toBe(200);
    // Each email makes the tries new, so there are three of them for one question.
    const mailIt = () => ipad.ask(askItsMeByEmail, { params: { shop, id: second.body.id } });
    for (let n = 0; n < 3; n++) expect((await mailIt()).status).toBe(200);
    expect((await mailIt()).code).toBe("too_often");
    expect((await ask()).status).toBe(200);
    expect((await ask()).code).toBe("too_often");
  });

  it("says so when it is dark while the shop is open, and takes it back when it is there again", async () => {
    await stage.given.clock({ to: "2027-04-16T07:50:00-05:00" });
    const { ipad } = await tablet();
    await ipad.call(setThisDevice, { params, body: { place: "counter" } });
    await pulse(ipad, { tablet: awake });
    const ana = await stage.team("ana");
    await phoneOf(ana, "phone-of-ana");
    // Somebody unlocks the door first. In the first quarter of an hour nobody hears anything.
    await stage.given.clock({ to: "2027-04-16T08:10:00-05:00" });
    expect(on("phone-of-ana")).toEqual([]);
    await stage.given.clock({ to: "2027-04-16T08:16:00-05:00" });
    expect(on("phone-of-ana")).toEqual(["The tablet at the counter is off"]);
    await pulse(ipad, { tablet: awake });
    await stage.given.clock({ minutes: 1 });
    expect(on("phone-of-ana")).toEqual([]);
    // Once a day is enough.
    await stage.given.clock({ minutes: 30 });
    expect(on("phone-of-ana")).toEqual([]);
  });

  it("tells the owner when three people were there and nobody tapped", async () => {
    const jamie = await stage.team("jamie");
    const ana = await stage.team("ana");
    await phoneOf(ana, "phone-of-ana");
    void jamie;
    const numbers: { b: Browser; number: string }[] = [];
    for (const name of ["Dana Kim", "Owen Lee", "Sam Ortiz"]) {
      const c = await stage.customer(name);
      const { number } = await stage.given.order({ email: c.email, name, lines: [{ coffee: GUJI }] });
      numbers.push({ b: c.browser, number });
    }
    for (const { number } of numbers) await stage.given.until({ number, status: "ready" });
    await stage.given.clock({ to: "2027-04-21T10:12:00-05:00" });
    for (const { b, number } of numbers) {
      await b.call(sayHere, { params: { number }, body: { what: "counter" } });
      await stage.given.clock({ minutes: 21 });
    }
    expect(on("phone-of-ana")).toContain("Three people were here, and nobody tapped");
    const [ringing] = on("phone-of-ana").filter((t) => t.includes("is at the counter"));
    expect(ringing).toBeUndefined();
  });

  it("everybody chooses what comes, a vacation is quiet, and the work of the day goes to the others", async () => {
    const [ana, mia, jamie] = [await stage.team("ana"), await stage.team("mia"), await stage.team("jamie")];
    await phoneOf(ana, "phone-of-ana");
    await phoneOf(mia, "phone-of-mia");
    await phoneOf(jamie, "phone-of-jamie");
    const seen = await ana.call(getPhoneAlerts, { params });
    expect(seen).toMatchObject({ vacationUntil: null, someoneElseCanAnswer: true, hasTablet: false });
    expect(seen.alerts.filter((a) => !a.on).map((a) => a.topic)).toEqual(["new_order"]);
    expect((await jamie.call(getPhoneAlerts, { params })).alerts.map((a) => a.topic)).toEqual([
      "here",
      "sold",
      "question",
    ]);
    expect((await jamie.ask(setPhoneAlerts, { params, body: { payout: true } })).code).toBe("not_yours");
    await ana.call(setPhoneAlerts, { params, body: { new_order: true } });
    const order = () =>
      stage.given.order({ email: "lee@example.com", name: "Lee Park", lines: [{ coffee: GUJI }] });
    await order();
    expect(stage.outside.notices.on("phone-of-ana")).toMatchObject([
      { title: "New order: 1 bag of Guji Hambela", body: "For Tuesday.", sound: "none" },
    ]);
    expect(on("phone-of-mia")).toEqual([]);

    await ana.call(setVacation, { body: { until: "2027-04-28" } });
    await mia.call(setVacation, { body: { until: "2027-04-28" } });
    expect((await ana.call(getPhoneAlerts, { params })).someoneElseCanAnswer).toBe(false);
    await order();
    expect(on("phone-of-ana")).toHaveLength(1);
    // Tuesday, six o'clock, and nobody has pressed the button. Both are away, so Jamie hears it.
    await stage.given.clock({ to: "2027-04-20T18:01:00-05:00" });
    expect(on("phone-of-jamie")).toEqual(["Did you roast today?"]);
    expect(on("phone-of-mia")).toEqual([]);
    expect((await jamie.ask(pauseShop, { params, body: { until: null } })).code).toBe("not_yours");
  });

  it("wakes a phone with one of our widgets when something in the shop has changed, and never more than three times an hour", async () => {
    const ana = await stage.team("ana");
    const jamie = await stage.team("jamie");
    const body = { platform: "ios", timeZone: "America/Chicago" } as const;
    await ana.call(keepTeamPhone, { body: { ...body, token: "phone-of-ana", hasWidget: true } });
    await jamie.call(keepTeamPhone, { body: { ...body, token: "phone-of-jamie" } });
    const woken = () => stage.outside.notices.woken.filter((t) => t.startsWith("phone-of"));
    const minutes = async (n: number) => {
      await stage.given.clock({ minutes: n });
      await stage.settle();
    };
    // The first time it only learns how the shop looks.
    await minutes(1);
    expect(woken()).toEqual(["phone-of-ana"]);
    await minutes(30);
    expect(woken()).toHaveLength(1);
    // Three orders in a few minutes are one change, and the phone without a widget is left alone.
    for (const email of ["dana@example.com", "sam@example.com", "lee@example.com"])
      await stage.given.order({
        email,
        name: "Some Body",
        lines: [{ coffee: "blue-door/ethiopia-guji-hambela" }],
      });
    await minutes(1);
    await stage.given.order({
      email: "omar@example.com",
      name: "Omar Diaz",
      lines: [{ coffee: "blue-door/ethiopia-guji-hambela" }],
    });
    await minutes(5);
    expect(woken()).toHaveLength(2);
    // What has come since then waits for the next turn.
    await minutes(20);
    expect(woken()).toEqual(["phone-of-ana", "phone-of-ana", "phone-of-ana"]);
    // Somebody took the widget away.
    await ana.call(keepTeamPhone, { body: { ...body, token: "phone-of-ana", hasWidget: false } });
    await stage.given.order({
      email: "ruth@example.com",
      name: "Ruth Adler",
      lines: [{ coffee: "blue-door/ethiopia-guji-hambela" }],
    });
    await minutes(30);
    expect(woken()).toHaveLength(3);
  });
});
