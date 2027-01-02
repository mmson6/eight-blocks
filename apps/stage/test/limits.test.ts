import {
  callForClaim,
  findOrder,
  followByEmail,
  getWork,
  importFromStore,
  joinWaitlist,
  listCoffees,
  pay,
  reportConcern,
  sendClaimCode,
  startCheckout,
  startClaim,
  stopEmails,
} from "@eightblocks/contracts";
import { stopToken } from "@eightblocks/core";
import { sql } from "kysely";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { adminUrl, type Browser, type StageForTest, startStage } from "./harness";

// Limits against misuse (docs/JOBS_AND_MESSAGES.md, part 6). Over the limit the answer is "Please wait a few minutes", and
// never a hint whether an account exists.

const listing = "halsted-street-coffee";

describe.skipIf(!adminUrl)("limits against misuse", () => {
  let stage: StageForTest;
  beforeEach(async () => {
    stage = await startStage({ CALL_LIMITS: "on", WEB_KEY: "our-website" });
  });
  afterEach(async () => {
    expect(stage.problems).toEqual([]);
    await stage.close();
  });
  /** A browser at one address on the network, behind our website. */
  const at = (address: string): Browser =>
    stage.browser().with({ "x-visitor-address": address, "x-web-key": "our-website" });
  const codes = async (times: number, ask: (n: number) => Promise<{ code: string | undefined }>) => {
    const all: (string | undefined)[] = [];
    for (let n = 1; n <= times; n++) all.push((await ask(n)).code);
    return all;
  };
  const passed = (n: number) => Array.from({ length: n }, () => undefined);

  it("counts by address, begins again after the hour, and does not listen to who claims to be somebody else", async () => {
    const find = (b: Browser, email = "dana@example.com") => b.ask(findOrder, { body: { email } });
    const one = at("203.0.113.7");
    expect(await codes(6, () => find(one))).toEqual([...passed(5), "too_often"]);
    // Somebody else goes on as if nothing had happened.
    expect((await find(at("203.0.113.8"))).code).toBeUndefined();
    // A caller who is not our website cannot choose whose calls they are.
    const liar = (n: number) => stage.browser().with({ "x-visitor-address": `198.51.100.${n}` });
    expect(await codes(6, (n) => find(liar(n)))).toEqual([...passed(5), "too_often"]);
    // A home with the newer kind of address has billions of them. It is one visitor all the same.
    const home = (n: number) => at(`2001:db8:85a3:8d3::${n}`);
    expect(await codes(6, (n) => find(home(n)))).toEqual([...passed(5), "too_often"]);
    expect((await find(at("2001:db8:85a3:8d4::1"))).code).toBeUndefined();
    await stage.given.clock({ minutes: 60 });
    expect((await find(one)).code).toBeUndefined();
    // The address itself is nowhere.
    const { rows } = await sql<{ key: string }>`select key from call_count`.execute(stage.world.db);
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.map((r) => r.key).join(" ")).not.toMatch(/203\.0|198\.51/);
  });

  it("lets nobody fill our lists, but everybody stop our emails", async () => {
    const one = at("203.0.113.7");
    const wait = (n: number) =>
      one.ask(joinWaitlist, { body: { about: "home_roaster", email: `x${n}@example.com` } });
    const all = await codes(21, wait);
    expect(all.at(-1)).toBe("too_often");
    expect(all.slice(0, 20)).toEqual(passed(20));
    const concern = () =>
      one.ask(reportConcern, {
        body: { roasteryId: "11111111-1111-4111-8111-111111111111", kind: "other", body: "Hm, no." },
      });
    // What does not exist counts, too.
    expect(await codes(6, concern)).toEqual([...Array.from({ length: 5 }, () => "not_found"), "too_often"]);
    expect(
      (await one.ask(followByEmail, { params: { shop: "blue-door" }, body: { email: "a@example.com" } }))
        .code,
    ).toBeUndefined();
    const token = stopToken(stage.app.secrets, "a@example.com", "roast_days", null);
    for (let n = 0; n < 30; n++) {
      expect((await one.ask(stopEmails, { params: { token }, query: {} })).code).toBeUndefined();
    }
  });

  it("answers 300 looks and 60 changes in a minute", async () => {
    const one = at("203.0.113.7");
    const look = () => one.ask(listCoffees, { query: { market: "chicago", count: 1 } });
    const answers = [];
    for (let n = 0; n < 301; n++) answers.push((await look()).code);
    expect(answers.filter(Boolean)).toEqual(["too_often"]);
    await stage.given.clock({ minutes: 1 });
    expect((await look()).code).toBeUndefined();
  });

  it("gives more room to the network of a shop, because everybody in it is one address", async () => {
    const { person } = await stage.given.signedIn({ email: "jamie@bluedoorroasters.example" });
    const wifi = "203.0.113.20";
    const find = (b: Browser) => b.ask(findOrder, { body: { email: "dana@example.com" } });
    // Somebody of the team works there. The customers beside them are not stopped after five.
    await (await at(wifi).signIn(person)).call(getWork, { params: { shop: "blue-door" } });
    expect(await codes(51, () => find(at(wifi)))).toEqual([...passed(50), "too_often"]);
    // The next day nobody of a shop has been there.
    await stage.given.clock({ minutes: 25 * 60 });
    expect(await codes(6, () => find(at(wifi)))).toEqual([...passed(5), "too_often"]);
  });

  it("sends five codes an hour to one inbox, from wherever they are asked, with an account or without", async () => {
    const ask = async (n: number, email: string) => {
      const { statusCode } = await at(`203.0.113.${n}`).raw({
        method: "POST",
        url: "/v1/auth/email-otp/send-verification-otp",
        body: { email, type: "sign-in" },
        headers: { origin: "http://localhost:3000" },
      });
      return statusCode;
    };
    for (const email of ["ana@bluedoorroasters.example", "nobody@example.com"]) {
      const all = [];
      for (let n = 1; n <= 6; n++) all.push(await ask(n, email));
      expect(all).toEqual([200, 200, 200, 200, 200, 429]);
      expect(
        (await stage.given.mails({ to: email })).filter((m) => m.template === "sign_in_code"),
      ).toHaveLength(5);
    }
    // The library has other calls that write to an inbox. They are closed.
    for (const path of ["/email-otp/request-password-reset", "/forget-password/email-otp", "/update-user"])
      expect((await stage.browser().auth(path, { email: "dana@example.com" })).status).toBe(404);
  });

  it("stops somebody who tries many cards, also over many checkouts", async () => {
    const [size] = (
      await sql<{ id: string; shop: string }>`
        select v.id, p.roastery_id as shop from product_variant v join product p on p.id = v.product_id
        where p.slug = 'ethiopia-guji-hambela' and v.size_label = '12 oz'`.execute(stage.world.db)
    ).rows;
    const one = at("203.0.113.7");
    const tryCard = async (n: number) => {
      const { checkoutId: id, bag } = await one.call(startCheckout, {
        body: {
          email: `x${n}@example.com`,
          name: "Xenia Ode",
          lines: [{ variantId: size?.id ?? "", grind: "whole_bean", quantity: 1, from: "roast", saw: null }],
          shops: [{ roasteryId: size?.shop ?? "", get: "pickup", trips: "one" }],
          address: null,
        },
      });
      const payWith = (totalCents: number) =>
        one.ask(pay, { params: { id }, body: { cardToken: "card_4000000000000002", totalCents } });
      const first = await payWith(bag.totalCents);
      // The $3.00 are for one card once, so the second checkout with it asks about another total.
      const body = first.body as { status?: string; bag?: { totalCents: number } };
      return body.status === "changed" ? payWith(body.bag?.totalCents ?? 0) : first;
    };
    const all: string[] = [];
    for (let n = 1; n <= 11; n++) {
      const answer = await tryCard(n);
      all.push(answer.code ?? (answer.body as { status: string }).status);
    }
    expect(all.slice(0, 10).every((s) => s === "declined")).toBe(true);
    expect(all.at(-1)).toBe("too_often");
  });

  it("calls and writes to a shop three times a day at most, however many people claim its page", async () => {
    const claims: { b: Browser; id: string }[] = [];
    for (const who of ["a", "b", "c", "d"]) {
      const { person } = await stage.given.signedIn({ email: `${who}@example.com`, name: "Pat Doe" });
      const b = await at(`203.0.113.${claims.length + 1}`).signIn(person);
      const { id } = await b.call(startClaim, { body: { listing, name: "Pat Doe", says: "owner" } });
      claims.push({ b, id });
    }
    const [a, b, c, d] = claims;
    if (!a || !b || !c || !d) throw new Error("Four people");
    const send = (x: { b: Browser; id: string }) => x.b.ask(sendClaimCode, { params: { id: x.id } });
    expect((await send(a)).code).toBeUndefined();
    expect((await a.b.ask(callForClaim, { params: { id: a.id }, body: { at: null } })).code).toBe(
      "too_often",
    );
    await stage.given.clock({ minutes: 2 });
    expect((await send(b)).code).toBeUndefined();
    expect((await send(c)).code).toBeUndefined();
    expect((await send(d)).details).toEqual({ why: "many" });
    await stage.given.clock({ days: 1 });
    expect((await send(d)).code).toBeUndefined();
  });

  it("looks into a shop's own store three times an hour", async () => {
    const ana = await stage.team("ana");
    const look = () =>
      ana.ask(importFromStore, { params: { shop: "blue-door" }, body: { url: "nothing-here.example" } });
    const all = await codes(4, look);
    expect(all.at(-1)).toBe("too_often");
    expect(all.slice(0, 3)).not.toContain("too_often");
  });
});
