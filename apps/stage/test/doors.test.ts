import { type EndpointSpec, startClaim } from "@eightblocks/contracts";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { anyInput } from "./any-input";
import { type Answer, adminUrl, type Browser, type StageForTest, startStage } from "./harness";

// A stranger at every door (docs/PRINCIPLES.md, part 7). The list is what the server itself has opened, so a call that somebody
// adds tomorrow is in it without a word here. Each gets an input that its schema takes: what we hear is about the door.

const SHOP_DOORS = ["staff", "manager", "owner", "member", "numbers"];
const OUR_DOORS = ["us", "us_everything"];

describe.skipIf(!adminUrl)("a stranger at every door", () => {
  let stage: StageForTest;
  let calls: readonly EndpointSpec[];
  /** An order of Dana's, and the payment behind it. */
  let order: { readonly number: string; readonly checkoutId: string };
  let dana: { readonly email: string; readonly browser: Browser };

  beforeAll(async () => {
    stage = await startStage();
    calls = (stage.server as unknown as { opened: EndpointSpec[] }).opened;
    dana = await stage.customer();
    order = await stage.given.order({
      email: dana.email,
      lines: [{ coffee: "blue-door/ethiopia-guji-hambela" }],
    });
  });
  afterAll(async () => {
    await stage.close();
  });

  /** Knocks with an input that is right in form, at Blue Door and for Dana's order. */
  async function knock(browser: Browser, spec: EndpointSpec, at: object): Promise<Answer<unknown>> {
    const params = {
      ...(spec.params ? anyInput(spec.params) : {}),
      ...(spec.params && "shop" in spec.params.shape ? { shop: "blue-door" } : {}),
      ...(spec.params && "number" in spec.params.shape ? { number: order.number } : {}),
      ...(spec.path.startsWith("/v1/shop/checkouts/") ? { id: order.checkoutId } : {}),
      ...at,
    };
    return browser.ask(
      spec as never,
      {
        params,
        ...(spec.query ? { query: anyInput(spec.query) } : {}),
        ...(spec.body ? { body: anyInput(spec.body) } : {}),
      } as never,
    );
  }
  /** Knocks at each door of a list, and names all that did not answer as they should. */
  async function hears(
    browser: Browser,
    specs: readonly EndpointSpec[],
    isRight: (a: Answer<unknown>) => boolean,
    at: object = {},
  ): Promise<void> {
    const wrong: string[] = [];
    for (const spec of specs) {
      const answer = await knock(browser, spec, at);
      if (!isRight(answer)) {
        wrong.push(
          `${spec.id} (${spec.door}): ${answer.status} ${JSON.stringify(answer.body).slice(0, 160)}`,
        );
      }
    }
    if (wrong.length > 0) throw new Error(`${wrong.length} doors answer otherwise:\n${wrong.join("\n")}`);
  }
  const behind = (doors: readonly string[]) => calls.filter((c) => doors.includes(c.door));

  it("knows every call, each by one name and one address", () => {
    expect(calls.length).toBeGreaterThan(400);
    expect(new Set(calls.map((c) => c.id)).size).toBe(calls.length);
    expect(new Set(calls.map((c) => `${c.method} ${c.path.replaceAll(/:\w+/g, ":")}`)).size).toBe(
      calls.length,
    );
  });

  it("nobody: asked to sign in, and our own pages do not exist", async () => {
    const nobody = stage.browser();
    await hears(
      nobody,
      behind(["signed_in", "customer", ...SHOP_DOORS]),
      (a) => a.status === 401 && a.code === "sign_in",
    );
    await hears(nobody, behind(OUR_DOORS), (a) => a.status === 404);
    // What is for machines wants a signature.
    await hears(nobody, behind(["machine"]), (a) => a.status >= 400 && a.status < 500);
  });

  it("an open door never breaks, whatever somebody sends", async () => {
    await hears(stage.browser(), behind(["everybody"]), (a) => a.status < 500 && a.status !== 401);
  });

  it("another customer: no order, no shop, no page of ours", async () => {
    const { browser } = await stage.customer("Sam Stranger");
    const about = behind(["customer"]).filter((c) => c.path.includes(":"));
    expect(about.length).toBeGreaterThan(15);
    await hears(browser, about, (a) => a.status === 404);
    await hears(browser, behind(SHOP_DOORS), (a) => a.status === 404);
    await hears(browser, behind(OUR_DOORS), (a) => a.status === 404);
  });

  it("nobody goes on with somebody else's claim of a page", async () => {
    const { id } = await dana.browser.call(startClaim, {
      body: { listing: "kedzie-roasting-works", name: "Dana Kim", says: "owner" },
    });
    const { browser } = await stage.customer("Sam Stranger");
    const steps = calls.filter((c) => c.path.startsWith("/v1/me/claims/:id/"));
    expect(steps.length).toBeGreaterThan(3);
    await hears(browser, steps, (a) => a.status === 404, { id });
  });

  it("the owner of another shop is a stranger too", async () => {
    const theo = await stage.team("theo");
    await hears(theo, behind(SHOP_DOORS), (a) => a.status === 404);
    await hears(theo, behind(OUR_DOORS), (a) => a.status === 404);
  });

  it("somebody of the team, but not for this", async () => {
    const jamie = await stage.team("jamie");
    await hears(jamie, behind(["owner", "numbers"]), (a) => a.status === 403 && a.code === "not_yours");
  });

  it("whoever may come in is let in: every page that a role has opens for it", async () => {
    // Only what is read, and only what is about the shop or about Dana's order there. The others need the id of something.
    const isHere = (c: EndpointSpec) =>
      c.method === "GET" && Object.keys(c.params?.shape ?? {}).every((k) => k === "shop" || k === "number");
    const opens = async (browser: Browser, doors: readonly string[]) => {
      const pages = behind(doors).filter((c) => c.path.startsWith("/v1/roaster/:shop") && isHere(c));
      expect(pages.length).toBeGreaterThan(3);
      // "No such invoice" is an answer. "No such roastery" is a shut door.
      const isShut = (a: Answer<unknown>) =>
        [401, 403].includes(a.status) ||
        (a.status === 404 && JSON.stringify(a.body).includes("No such roastery"));
      await hears(browser, pages, (a) => !isShut(a));
    };
    await opens(await stage.team("ana"), SHOP_DOORS);
    await opens(await stage.team("mia"), ["staff", "manager", "member", "numbers"]);
    await opens(await stage.team("jamie"), ["staff", "member"]);
    const { person } = await stage.given.signedIn({ email: "taxes@example.com" });
    const { id } = await stage.world.db
      .selectFrom("roastery")
      .select("id")
      .where("slug", "=", "blue-door")
      .executeTakeFirstOrThrow();
    await stage.world.db
      .insertInto("roastery_member")
      .values({ roastery_id: id, user_id: person.id, role: "accountant" })
      .execute();
    const books = await stage.browser().signIn(person);
    await opens(books, ["member", "numbers"]);
    await hears(
      books,
      behind(["staff", "manager", "owner"]),
      (a) => a.status === 403 && a.code === "not_yours",
    );
  });

  it("one of us without the passkey, and one who only answers customers", async () => {
    const { person } = await stage.given.signedIn({ email: "jamie@eightblocks.example" });
    const without = await stage.browser().signIn(person);
    await hears(without, behind(OUR_DOORS), (a) => a.code === "passkey_needed");
    const jamie = await stage.us("jamie");
    await hears(jamie, behind(["us_everything"]), (a) => a.status === 403 && a.code === "not_yours");
    // To be one of us opens no shop.
    await hears(jamie, behind(SHOP_DOORS), (a) => a.status === 404);
  });

  it("nothing of all this changed anything", async () => {
    const mine = await dana.browser.raw({ method: "GET", url: `/v1/shop/orders/${order.number}` });
    expect(mine.statusCode).toBe(200);
    expect((mine.json() as { state: { is: string } }).state.is).toBe("in_a_roast");
    expect(stage.problems).toEqual([]);
  });
});
