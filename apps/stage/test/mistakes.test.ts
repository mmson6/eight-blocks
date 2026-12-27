import { fixMistake, getOurDay, home, listMistakes, saveAddress, tellMistake } from "@eightblocks/contracts";
import { HelperSilent } from "@eightblocks/core";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { adminUrl, type StageForTest, startStage } from "./harness";

// "That is our mistake, and we already know about it" (Web 10.30). How we know.

const PALMER = {
  id: null,
  recipient: "Dana Kim",
  street: "3411 W Palmer St",
  unit: null,
  city: "Chicago",
  region: "IL",
  postalCode: "60647",
  isDefault: false,
};
const BROKEN = {
  side: "browser",
  place: "/[market]/roasters/[slug]",
  said: "TypeError: x is not a function",
} as const;
const IPHONE =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 19_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/19.1 Mobile/15E148 Safari/604.1";

describe.skipIf(!adminUrl)("a mistake of ours", () => {
  let stage: StageForTest;
  beforeEach(async () => {
    stage = await startStage({ WEB_KEY: "our-website-and-nobody-else", CALL_LIMITS: "on" });
  });
  afterEach(() => stage.close());

  /** A visitor whom the website passes on, each from another home. */
  let visitors = 0;
  const visitor = (address = `198.51.100.${++visitors}`) =>
    stage.browser().with({
      "x-web-key": "our-website-and-nobody-else",
      "x-visitor-address": address,
      "user-agent": IPHONE,
    });
  const list = async () => (await (await stage.us()).call(listMistakes, {})).mistakes;
  const titles = async () => (await stage.given.alarms()).map((a) => a.title);

  it("a call that breaks is kept, without whom it hit, and we hear of it once", async () => {
    const dana = await stage.customer();
    dana.browser.with({ "x-web-key": "our-website-and-nobody-else", "x-visitor-address": "198.51.100.1" });
    stage.outside.labels.checkAddress = () =>
      Promise.reject(new TypeError(`Cannot read "Dana Kim, 3411 W Palmer St" of dana@example.com`));
    const tried = await dana.browser.raw({
      method: "POST",
      url: saveAddress.path,
      body: PALMER,
      headers: { "x-request-id": "tap-0123456789" },
    });
    expect(tried.statusCode).toBe(500);
    // Nothing of the error reaches whoever pressed.
    expect(tried.body).not.toMatch(/Dana|Palmer|TypeError/);
    // This is what the test wanted. Otherwise a line in the log fails it.
    expect(stage.problems.splice(0)).toHaveLength(1);

    expect(await list()).toEqual([
      expect.objectContaining({
        side: "api",
        place: `POST ${saveAddress.path}`,
        said: "TypeError: Cannot read (text) of (email)",
        times: 1,
        trace: "tap-0123456789",
        device: null,
        fixedAt: null,
      }),
    ]);
    await stage.given.clock({ minutes: 6 });
    const rang = (await stage.given.alarms()).filter((a) => a.title === "Something of ours broke");
    expect(rang).toHaveLength(1);
    expect(rang[0]).toMatchObject({
      loud: false,
      text: `POST ${saveAddress.path}. TypeError: Cannot read (text) of (email)`,
    });
    await stage.given.clock({ minutes: 6 });
    expect((await titles()).filter((t) => t === "Something of ours broke")).toHaveLength(1);

    const day = await (await stage.us()).call(getOurDay, {});
    expect(day.running.mistakes).toBe(1);
    expect(day.needs).toContainEqual(expect.objectContaining({ kind: "mistakes", count: 1 }));
  });

  it("a company that does not answer is no mistake of ours", async () => {
    stage.outside.labels.checkAddress = () => Promise.reject(new HelperSilent("EasyPost"));
    const dana = await stage.customer();
    dana.browser.with({ "x-web-key": "our-website-and-nobody-else", "x-visitor-address": "198.51.100.1" });
    expect((await dana.browser.ask(saveAddress, { body: PALMER })).status).toBe(200);
    expect(await list()).toEqual([]);
  });

  it("one odd browser is not enough, the same thing in three of them is", async () => {
    for (const times of [1, 2, 3]) {
      await visitor().call(tellMistake, { body: BROKEN });
      await stage.given.clock({ minutes: 6 });
      expect((await titles()).includes("Something of ours broke")).toBe(times === 3);
    }
    expect(await list()).toEqual([
      expect.objectContaining({ ...BROKEN, times: 3, device: "Safari on iPhone", trace: null }),
    ]);
  });

  it("what comes from outside is cleaned once more", async () => {
    await visitor().call(tellMistake, {
      body: {
        side: "browser",
        place: "/orders/EB-1042-A/3fkd93kfjw03?key=abc",
        said: `Error: no "Dana Kim" at dana@example.com, see https://eightblocks.market/stop/abc\n\n4242424242424242`,
      },
    });
    expect(await list()).toEqual([
      expect.objectContaining({
        place: "/orders/…/…",
        said: "Error: no (text) at (email), see (address) (number)",
      }),
    ]);
  });

  it("the page that the website could not make has the word of its calls", async () => {
    await visitor()
      .with({
        "x-web-key": "our-website-and-nobody-else",
        "x-visitor-address": "198.51.100.77",
        "x-request-id": "page-0123456789",
      })
      .call(tellMistake, { body: { ...BROKEN, side: "website" } });
    expect(await list()).toEqual([
      expect.objectContaining({ side: "website", trace: "page-0123456789", device: null }),
    ]);
  });

  it("fixed is fixed, until it comes back", async () => {
    const website = { ...BROKEN, side: "website" } as const;
    await visitor().call(tellMistake, { body: website });
    await visitor().call(tellMistake, { body: website });
    const [m] = await list();
    const mike = await stage.us();
    await mike.call(fixMistake, { params: { id: m?.id ?? "" } });
    expect((await list())[0]).toMatchObject({ times: 2, fixedAt: expect.any(String) });
    expect((await mike.call(getOurDay, {})).running.mistakes).toBe(0);
    // A second time there is nothing to fix.
    expect((await mike.ask(fixMistake, { params: { id: m?.id ?? "" } })).code).toBe("not_found");
    await stage.given.clock({ minutes: 6 });
    expect(await titles()).not.toContain("Something of ours broke");

    await visitor().call(tellMistake, { body: website });
    expect((await list())[0]).toMatchObject({ id: m?.id, times: 1, fixedAt: null });
    await stage.given.clock({ minutes: 6 });
    expect(await titles()).toContain("Something of ours broke");
  });

  it("many in ten minutes ring, and nobody alone can make it ring", async () => {
    const one = visitor();
    for (let i = 0; i < 10; i++) await one.call(tellMistake, { body: BROKEN });
    expect((await one.ask(tellMistake, { body: BROKEN })).code).toBe("too_often");
    await stage.given.clock({ minutes: 6 });
    expect(await titles()).not.toContain("Our own pages break again and again");
    await visitor().call(tellMistake, { body: BROKEN });
    await visitor().call(tellMistake, { body: BROKEN });
    await stage.given.clock({ minutes: 3 });
    await stage.given.clock({ minutes: 3 });
    // The first ten are more than ten minutes old by now, unless the watch came by before that.
    for (let i = 0; i < 11; i++) await visitor().call(tellMistake, { body: BROKEN });
    await stage.given.clock({ minutes: 6 });
    const rang = (await stage.given.alarms()).find((a) => a.title === "Our own pages break again and again");
    expect(rang).toMatchObject({ loud: true });
    // Nobody reads that a company called Eight Blocks does not answer.
    expect((await titles()).filter((t) => t.startsWith("Eight Blocks"))).toEqual([]);
  });

  it("a job and an email that stop are on the list, too", async () => {
    stage.outside.mailbox.send = () => Promise.reject(new RangeError("too long"));
    const dana = await stage.customer();
    dana.browser.with({ "x-web-key": "our-website-and-nobody-else", "x-visitor-address": "198.51.100.1" });
    await stage.given.order({
      email: dana.email,
      name: "Dana Kim",
      lines: [{ coffee: "blue-door/ethiopia-guji-hambela" }],
    });
    await stage.settle();
    const places = (await list()).filter((m) => m.side === "worker").map((m) => m.place);
    expect(places).toContain("email receipt");
    expect(stage.problems.splice(0).length).toBeGreaterThan(0);
  });

  it("goes after thirty days", async () => {
    await visitor().call(tellMistake, { body: BROKEN });
    await stage.given.clock({ days: 29 });
    expect(await list()).toHaveLength(1);
    await stage.given.clock({ days: 3 });
    expect(await list()).toEqual([]);
    expect((await visitor().ask(home, { query: {} })).status).toBe(200);
  });
});
