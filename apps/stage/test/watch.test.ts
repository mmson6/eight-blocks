import {
  type EndpointSpec,
  findCustomers,
  getOurDay,
  getRoast,
  getToday,
  home,
  type InputOf,
  listCoffees,
  listCustomers,
  listNotes,
  listOrders,
  listOurShops,
  listPayments,
  listRoasters,
  listShopCoffees,
  listShopOrders,
  listShopProblems,
} from "@eightblocks/contracts";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { adminUrl, type Browser, type StageForTest, startStage } from "./harness";

// What we can see of a call from outside: the word that goes with it to the email, and how often it asked the database.

const shop = "blue-door";
const market = "chicago";
const COFFEES = ["ethiopia-guji-hambela", "rwanda-nyamasheke", "honduras-marcala"];

interface Line {
  readonly msg: string;
  readonly trace: string;
  readonly route: string;
  readonly queries: number;
}

describe.skipIf(!adminUrl)("what we can see", () => {
  let stage: StageForTest;
  const lines: Line[] = [];
  beforeEach(async () => {
    lines.length = 0;
    stage = await startStage({}, (line) => void lines.push(JSON.parse(line) as Line));
  });
  afterEach(() => stage.close());

  it("one word goes from the tap to the email", async () => {
    const ana = await stage.team("ana");
    const word = "tap-0123456789";
    const answer = await ana.raw({
      method: "POST",
      url: `/v1/roaster/${shop}/team/invites`,
      headers: { "x-request-id": word },
      body: { email: "sam@example.com", role: "staff" },
    });
    expect(answer.statusCode).toBeLessThan(300);
    expect(answer.headers["x-request-id"]).toBe(word);
    await stage.settle();
    const { db } = stage.world;
    const waited = await db.selectFrom("outbox").select("trace").where("trace", "=", word).execute();
    expect(waited).toHaveLength(1);
    const sent = await db.selectFrom("message_sent").select(["template", "trace"]).execute();
    expect(sent).toContainEqual({ template: "team_invite", trace: word });
    expect(lines.filter((l) => l.trace === word).map((l) => l.msg)).toEqual(["answered"]);
  });

  it("the host and the monitor ask every few seconds, and fill no log", async () => {
    for (const url of ["/healthz", "/readyz", "/workerz"]) await stage.browser().raw({ method: "GET", url });
    expect(lines.filter((l) => l.msg === "answered")).toEqual([]);
  });

  it("nobody can write into our log with it", async () => {
    const long = `x${"y".repeat(500)}`;
    for (const word of ['"},{"level":60', long, "short"]) {
      const { headers } = await stage
        .browser()
        .raw({ method: "GET", url: "/v1/shop/status", headers: { "x-request-id": word } });
      expect(headers["x-request-id"]).toMatch(/^[0-9a-f-]{36}$/);
    }
  });

  it("a list asks the database as often for many rows as for a few", async () => {
    const dana = await stage.customer();
    const [ana, us] = [await stage.team("ana"), await stage.us()];
    const orders = async (count: number) => {
      for (let i = 0; i < count; i++) {
        await stage.given.order({
          email: i % 2 === 0 ? dana.email : `guest${i}@example.com`,
          name: "Dana Kim",
          lines: [{ coffee: `${shop}/${COFFEES[i % COFFEES.length]}` }],
        });
      }
    };
    const count = async <const E extends EndpointSpec>(who: Browser, spec: E, input: InputOf<E>) => {
      lines.length = 0;
      await who.call(spec, input);
      const line = lines.find((l) => l.msg === "answered");
      return [spec.id, line?.queries ?? -1] as const;
    };
    const all = async () =>
      Object.fromEntries([
        await count(dana.browser, home, { query: { market } }),
        await count(dana.browser, listCoffees, { query: { market } }),
        await count(dana.browser, listRoasters, { query: { market } }),
        await count(dana.browser, listOrders, { query: {} }),
        await count(dana.browser, listNotes, {}),
        await count(ana, getToday, { params: { shop } }),
        await count(ana, listShopOrders, { params: { shop }, query: {} }),
        await count(ana, getRoast, { params: { shop, on: "2027-04-20" } }),
        await count(ana, listShopCoffees, { params: { shop } }),
        await count(ana, listCustomers, { params: { shop }, query: {} }),
        await count(ana, listShopProblems, { params: { shop } }),
        await count(us, getOurDay, {}),
        await count(us, listPayments, { query: {} }),
        await count(us, listOurShops, { query: {} }),
        await count(us, findCustomers, { query: {} }),
      ]);
    await orders(2);
    const few = await all();
    await orders(9);
    expect(await all()).toEqual(few);
  });
});
