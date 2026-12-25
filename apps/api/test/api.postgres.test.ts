import { createDatabase, migrate } from "@hereabouts/adapters";
import { createTempDatabase, ensureApiLogin, MIGRATIONS_DIR, type TempDatabase } from "@hereabouts/testing";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildApp } from "../src/app";
import { loadConfig } from "../src/config";
import { buildContainer, productionAdapters } from "../src/container";

// The real wiring, end to end: HTTP → use case → Postgres adapter → a migrated database,
// connected as the restricted API login so row-level security is in force.
// Needs PostgreSQL 16+. Set DATABASE_URL to run it; CI does.
const adminUrl = process.env.DATABASE_URL;

describe.skipIf(!adminUrl)("api against a real database", () => {
  let temp: TempDatabase;
  let app: Awaited<ReturnType<typeof buildApp>>;
  let roasteryId: string;
  let friendId: string;

  beforeAll(async () => {
    temp = await createTempDatabase(adminUrl as string);
    await migrate({ connectionString: temp.url, dir: MIGRATIONS_DIR });

    const seed = createDatabase(temp.url);
    const chicago = await seed
      .selectFrom("market")
      .select(["id", "timezone"])
      .where("slug", "=", "chicago")
      .executeTakeFirstOrThrow();
    const insert = (slug: string, name: string) =>
      seed
        .insertInto("roastery")
        .values({ market_id: chicago.id, timezone: chicago.timezone, slug, name })
        .returning("id")
        .executeTakeFirstOrThrow();
    roasteryId = (await insert("some-roastery", "Some Roastery")).id;
    friendId = (await insert("first-partner", "First Partner Roastery")).id;
    const trial = await seed
      .selectFrom("fee_plan")
      .select("id")
      .where("code", "=", "friend_trial")
      .executeTakeFirstOrThrow();
    await seed
      .insertInto("roastery_fee_assignment")
      .values({
        roastery_id: friendId,
        fee_plan_id: trial.id,
        starts_at: new Date("2026-01-01T00:00:00Z"),
        ends_at: null,
      })
      .execute();
    await seed.destroy();

    // Connect the way production does: a login with no rights of its own.
    const apiUrl = await ensureApiLogin(adminUrl as string, temp.url);
    const config = loadConfig({ NODE_ENV: "test", DATABASE_URL: apiUrl });
    const adapters = productionAdapters(config);
    app = await buildApp({ container: buildContainer(config, adapters), adapters });
  });

  afterAll(async () => {
    await app?.close();
    await temp?.drop();
  });

  it("GET /readyz reaches the database", async () => {
    const res = await app.inject({ method: "GET", url: "/readyz" });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ status: "ok", database: "ok" });
  });

  it("quotes the seeded standard plan for a roastery with no assignment", async () => {
    const res = await app.inject({
      method: "GET",
      url: `/v1/dev/commission-quote?roasteryId=${roasteryId}&acquisition=platform&orderSeq=first&itemSubtotalCents=2200`,
    });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ planCode: "standard", rateBps: 2500, commissionCents: 550 });
  });

  it("quotes no commission for the roastery on the friend_trial plan", async () => {
    const res = await app.inject({
      method: "GET",
      url: `/v1/dev/commission-quote?roasteryId=${friendId}&acquisition=platform&orderSeq=first&itemSubtotalCents=2200`,
    });
    expect(res.json()).toMatchObject({ planCode: "friend_trial", rateBps: 0, commissionCents: 0 });
  });
});
