import { readdirSync } from "node:fs";
import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { commissionFor } from "@eightblocks/core";
import {
  createTempDatabase,
  MIGRATIONS_DIR,
  seedLaunchFeePlans,
  type TempDatabase,
} from "@eightblocks/testing";
import { sql } from "kysely";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  createDatabase,
  type Database,
  firstOfUs,
  isDatabaseAway,
  lostPasskey,
  makePostgresFeePlanReader,
  migrate,
  pingDatabase,
} from "../src";

// These tests need a real PostgreSQL 16+. Set DATABASE_URL to run them; CI does.
const adminUrl = process.env.DATABASE_URL;
const ALL_MIGRATIONS = readdirSync(MIGRATIONS_DIR)
  .filter((f) => f.endsWith(".sql"))
  .sort();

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
        const dir = await mkdtemp(path.join(tmpdir(), "eb-migrations-"));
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
        const dir = await mkdtemp(path.join(tmpdir(), "eb-migrations-"));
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

  describe("migrate, while the site is open", () => {
    it("lets the others through and tries again, until nobody uses the table", async () => {
      const other = await createTempDatabase(adminUrl as string);
      const reader = new pg.Client({ connectionString: other.url });
      try {
        const dir = await mkdtemp(path.join(tmpdir(), "eb-migrations-"));
        await writeFile(path.join(dir, "0001_demo.sql"), "create table demo (id int primary key);");
        await migrate({ connectionString: other.url, dir });
        await writeFile(path.join(dir, "0002_note.sql"), "alter table demo add column note text;");

        // Somebody reads the table and does not finish.
        await reader.connect();
        await reader.query("begin; select * from demo");
        const lines: string[] = [];
        const running = migrate({
          connectionString: other.url,
          dir,
          log: (line) => {
            lines.push(line);
            // After the second try they are done.
            if (lines.length === 2) void reader.query("commit");
          },
          patience: { lockMs: 50, pauseMs: 100 },
        });
        expect((await running).applied).toEqual(["0002_note.sql"]);
        expect(lines[0]).toBe("0002_note.sql waits: somebody uses its table");
        expect(lines.at(-1)).toBe("applied 0002_note.sql");
      } finally {
        await reader.end();
        await other.drop();
      }
    });
  });

  describe("no wait without an end", () => {
    it("a question that takes too long is stopped", async () => {
      const short = createDatabase(temp.url, { longestMs: 100 });
      try {
        const begun = Date.now();
        await expect(sql`select pg_sleep(5)`.execute(short)).rejects.toMatchObject({ code: "57014" });
        expect(Date.now() - begun).toBeLessThan(3000);
        // A slow question is a mistake of ours, and we want to hear of it.
        const error = await sql`select pg_sleep(5)`.execute(short).catch((e: unknown) => e);
        expect(isDatabaseAway(error)).toBe(false);
      } finally {
        await short.destroy();
      }
    });

    it("so is one that waits for the rows of somebody else", async () => {
      const short = createDatabase(temp.url, { longestMs: 100 });
      const slow = new pg.Client({ connectionString: temp.url });
      try {
        await sql`create table held (id int primary key, n int)`.execute(db);
        await sql`insert into held values (1, 0)`.execute(db);
        await slow.connect();
        await slow.query("begin; update held set n = 1");
        await expect(sql`update held set n = 2`.execute(short)).rejects.toMatchObject({ code: "57014" });
      } finally {
        await slow.end();
        await short.destroy();
        await sql`drop table held`.execute(db);
      }
    });

    it("knows a database that is not there from a question that is wrong", async () => {
      const closed = createDatabase("postgres://nobody@127.0.0.1:1/nothing");
      const away = await sql`select 1`.execute(closed).catch((e: unknown) => e);
      expect(isDatabaseAway(away)).toBe(true);
      expect(isDatabaseAway(new Error("It failed", { cause: away }))).toBe(true);
      expect(await pingDatabase(closed)).toBe(false);
      await closed.destroy();

      const wrong = await sql`select nothing_like_it`.execute(db).catch((e: unknown) => e);
      expect(isDatabaseAway(wrong)).toBe(false);
      for (const code of ["57P01", "57P03", "53300", "08006"])
        expect(isDatabaseAway(Object.assign(new Error("x"), { code })), code).toBe(true);
      expect(isDatabaseAway("Connection terminated")).toBe(false);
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

  it("puts the first of our own people on the list, and only the first one", async () => {
    const at = new Date("2027-01-04T15:00:00Z");
    const mike = { email: "Mike@eightblocks.example", name: "Mike Son" };
    await expect(firstOfUs(db, { ...mike, email: "mike" }, at)).rejects.toThrow(/not an email/);
    expect(await firstOfUs(db, mike, at)).toBe("added");
    expect(await firstOfUs(db, { email: "eve@example.com", name: "Eve" }, at)).toBe("somebody_is_there");
    expect(await db.selectFrom("our_staff").select(["email", "can", "passkey_since"]).execute()).toEqual([
      { email: "mike@eightblocks.example", can: "everything", passkey_since: null },
    ]);
    const log = await db.selectFrom("audit_log").select(["actor", "action", "target_id"]).execute();
    expect(log).toEqual([
      { actor: "first-of-us", action: "staff_added", target_id: "mike@eightblocks.example" },
    ]);
  });

  it("forgets the passkey of one of our own people when nobody else can", async () => {
    const at = new Date("2027-01-04T15:00:00Z");
    await firstOfUs(db, { email: "mike@eightblocks.example", name: "Mike" }, at);
    await db.updateTable("our_staff").set({ passkey_since: at }).execute();
    await db
      .insertInto("auth_user")
      .values({ id: "mike", name: "Mike", email: "mike@eightblocks.example", email_verified: true })
      .execute();
    await db
      .insertInto("auth_passkey")
      .values({
        id: "key",
        user_id: "mike",
        public_key: "k",
        credential_id: "c",
        counter: 0,
        device_type: "singleDevice",
        backed_up: false,
      })
      .execute();
    expect(await lostPasskey(db, "eve@example.com", at)).toBe("not_on_the_list");
    expect(await lostPasskey(db, "Mike@eightblocks.example", at)).toBe("forgotten");
    expect(await db.selectFrom("auth_passkey").selectAll().execute()).toEqual([]);
    expect(await db.selectFrom("our_staff").select("passkey_since").execute()).toEqual([
      { passkey_since: null },
    ]);
  });

  // PostgreSQL takes 65,535 values in one question. The orders of one payout can be more.
  it("a question with 70,000 ids gets its answer", async () => {
    const ids = Array.from(
      { length: 70_000 },
      (_, i) => `00000000-0000-4000-8000-${`${i}`.padStart(12, "0")}`,
    );
    expect(await db.selectFrom("orders").select("id").where("id", "in", ids).execute()).toEqual([]);
  });

  it("pingDatabase is true for a live database", async () => {
    expect(await pingDatabase(db)).toBe(true);
  });
});
