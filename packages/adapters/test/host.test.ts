import { readFileSync } from "node:fs";
import path from "node:path";
import { MIGRATIONS_DIR } from "@eightblocks/testing";
import { sql } from "kysely";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDatabase, type Database, firstOfUs, lostPasskey, migrate, tenSums, withLook } from "../src";

// At a host the owner of our tables is no superuser, and may do less than the login of every other test. So this one takes a whole
// PostgreSQL for itself, an empty one, and does what docs/DEPLOY.md says, with the very lines that stand there.
// EMPTY_CLUSTER_URL=postgres://superuser@localhost:5433/postgres

const cluster = process.env.EMPTY_CLUSTER_URL;
const GUIDE = readFileSync(path.resolve(import.meta.dirname, "../../../docs/DEPLOY.md"), "utf8");
const ROLES = ["eb_app", "eb_system", "eb_numbers", "eb_auth"];

describe.skipIf(!cluster)("at a host", () => {
  const urlOf = (user: string, database = "host_test") => {
    const url = new URL(cluster as string);
    [url.username, url.password, url.pathname] = [user, user, `/${database}`];
    return url.toString();
  };
  const asSuperuser = async (...lines: string[]) => {
    const client = new pg.Client({ connectionString: cluster });
    await client.connect();
    try {
      for (const line of lines) await client.query(line);
    } finally {
      await client.end();
    }
  };
  const clean = () =>
    asSuperuser(
      "drop database if exists host_test with (force)",
      ...[...ROLES, "eb_api", "host_owner"].map((r) => `drop role if exists ${r}`),
    );
  const open: Database[] = [];
  const as = (user: string): Database => {
    const db = createDatabase(urlOf(user));
    open.push(db);
    return db;
  };

  beforeAll(async () => {
    await clean();
    await asSuperuser(
      // What Neon gives the owner: https://neon.com/docs/manage/roles
      "create role host_owner login createdb createrole bypassrls password 'host_owner'",
      "create database host_test owner host_owner",
    );
  });
  afterAll(async () => {
    for (const db of open) await db.destroy();
    await clean();
  });

  it("the migrations, the login of the API, the first of us, and ten sums", async () => {
    await migrate({ connectionString: urlOf("host_owner"), dir: MIGRATIONS_DIR });

    const lines = /```sql\n([\s\S]*?create role eb_api[\s\S]*?)```/.exec(GUIDE)?.[1];
    expect(lines).toBeDefined();
    const owner = as("host_owner");
    await sql.raw((lines ?? "").replace("'…'", "'eb_api'")).execute(owner);

    const at = new Date("2027-07-18T14:00:00Z");
    const mike = { email: "mike@eightblocks.example", name: "Mike Son" };
    expect(await firstOfUs(owner, mike, at)).toBe("added");
    const sums = await tenSums(owner);
    expect(sums).toHaveLength(10);
    expect(sums).toContainEqual({ what: "All lines of our books together, has to be 0", value: "0" });

    // The login of the API works for whoever it names, and by itself for nobody.
    const api = as("eb_api");
    const staff = await withLook(api, { kind: "system" }, (trx) =>
      trx.selectFrom("our_staff").select("email").execute(),
    );
    expect(staff).toEqual([{ email: mike.email }]);
    await expect(api.selectFrom("our_staff").selectAll().execute()).rejects.toThrow("permission denied");
    await expect(sql`alter table orders add column x int`.execute(api)).rejects.toThrow("must be owner");
    // The tables of the sign-in library are open to it all the time: the library asks them itself.
    expect(await api.selectFrom("auth_user").selectAll().execute()).toEqual([]);

    expect(await lostPasskey(owner, mike.email, at)).toBe("forgotten");
  });
});
