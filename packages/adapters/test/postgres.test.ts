import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { commissionFor } from "@hereabouts/core";
import {
  createTempDatabase,
  MIGRATIONS_DIR,
  seedLaunchFeePlans,
  type TempDatabase,
} from "@hereabouts/testing";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDatabase, type Database, makePostgresFeePlanReader, migrate, pingDatabase } from "../src";

// These tests need a real PostgreSQL 16+. Set DATABASE_URL to run them; CI does.
const adminUrl = process.env.DATABASE_URL;
const ALL_MIGRATIONS = [
  "0001_init.sql",
  "0002_markets_and_indexes.sql",
  "0003_row_level_security.sql",
  "0004_ready_stock_events_pickup.sql",
  "0005_orders_end_to_end.sql",
  "0006_app_and_version_1_1.sql",
  "0007_owner_tools.sql",
  "0008_numbers_and_problems.sql",
];

describe.skipIf(!adminUrl)("postgres adapters", () => {
  let temp: TempDatabase;
  let db: Database;

  beforeAll(async () => {
    temp = await createTempDatabase(adminUrl as string);
    db = createDatabase(temp.url);
  });

  afterAll(async () => {
    await db?.destroy();
    await temp?.drop();
  });

  describe("migrate", () => {
    it("applies every migration to an empty database, then does nothing the second time", async () => {
      const first = await migrate({ connectionString: temp.url, dir: MIGRATIONS_DIR });
      expect(first.applied).toEqual(ALL_MIGRATIONS);

      const second = await migrate({ connectionString: temp.url, dir: MIGRATIONS_DIR });
      expect(second.applied).toEqual([]);
      expect(second.alreadyApplied).toEqual(ALL_MIGRATIONS);
    });

    it("refuses to continue when a migration that already ran has been edited", async () => {
      const other = await createTempDatabase(adminUrl as string);
      try {
        const dir = await mkdtemp(path.join(tmpdir(), "hb-migrations-"));
        const file = path.join(dir, "0001_demo.sql");

        await writeFile(file, "create table demo (id int primary key);");
        await migrate({ connectionString: other.url, dir });

        await writeFile(file, "create table demo (id int primary key, note text);");
        await expect(migrate({ connectionString: other.url, dir })).rejects.toThrow(/edited after it ran/);
      } finally {
        await other.drop();
      }
    });

    it("rolls a failing migration back completely", async () => {
      const other = await createTempDatabase(adminUrl as string);
      const probe = createDatabase(other.url);
      try {
        const dir = await mkdtemp(path.join(tmpdir(), "hb-migrations-"));
        await writeFile(path.join(dir, "0001_bad.sql"), "create table half_done (id int); select 1/0;");

        await expect(migrate({ connectionString: other.url, dir })).rejects.toThrow(/rolled back/);

        const tables = await probe
          .selectFrom("information_schema.tables" as never)
          .select("table_name" as never)
          .where("table_name" as never, "=", "half_done" as never)
          .execute();
        expect(tables).toEqual([]);
      } finally {
        await probe.destroy();
        await other.drop();
      }
    });
  });

  describe("fee plan reader", () => {
    it("reads the seeded plans, and they match the fake that use-case tests rely on", async () => {
      const real = await makePostgresFeePlanReader(db).loadPricingData(crypto.randomUUID());
      const fake = await seedLaunchFeePlans().loadPricingData("any");

      const shape = (plans: typeof real.plans) =>
        plans
          .map((p) => ({
            code: p.code,
            rules: p.rules.map((r) => `${r.acquisition}/${r.orderSeq}=${r.rateBps}`).sort(),
          }))
          .sort((a, b) => a.code.localeCompare(b.code));

      expect(shape(real.plans)).toEqual(shape(fake.plans));
      expect(real.assignments).toEqual([]);
    });

    it("returns a roastery's plan assignment so the friend's shop pays no commission", async () => {
      const chicago = await db
        .selectFrom("market")
        .select(["id", "timezone"])
        .where("slug", "=", "chicago")
        .executeTakeFirstOrThrow();
      const roastery = await db
        .insertInto("roastery")
        .values({
          market_id: chicago.id,
          timezone: chicago.timezone,
          slug: "first-partner",
          name: "First Partner Roastery",
        })
        .returning("id")
        .executeTakeFirstOrThrow();
      const plan = await db
        .selectFrom("fee_plan")
        .select("id")
        .where("code", "=", "friend_trial")
        .executeTakeFirstOrThrow();
      await db
        .insertInto("roastery_fee_assignment")
        .values({
          roastery_id: roastery.id,
          fee_plan_id: plan.id,
          starts_at: new Date("2026-11-01T00:00:00Z"),
          ends_at: null,
        })
        .execute();

      const data = await makePostgresFeePlanReader(db).loadPricingData(roastery.id);
      const quote = commissionFor(data, {
        acquisition: "platform",
        orderSeq: "first",
        at: new Date("2026-12-01T00:00:00Z"),
      });

      expect(quote).toMatchObject({ planCode: "friend_trial", rateBps: 0 });
    });
  });

  it("pingDatabase is true for a live database", async () => {
    expect(await pingDatabase(db)).toBe(true);
  });
});
