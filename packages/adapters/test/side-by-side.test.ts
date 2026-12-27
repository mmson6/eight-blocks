import { type NewCompany, NotFound, plainDate, type Tx, type UnitOfWork } from "@hereabouts/core";
import { createTempDatabase, MIGRATIONS_DIR, type TempDatabase } from "@hereabouts/testing";
import { sql } from "kysely";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createDatabase, type Database, makePostgresUnit, makeSecrets, migrate, withLook } from "../src";

// Several people at once: a page is only looked at, and two changes that stand in each other's way both happen.
const adminUrl = process.env.DATABASE_URL;
const SYSTEM = { kind: "system" } as const;
const NOW = new Date("2027-04-15T14:12:00Z");

/** So many pieces of work meet here before any of them goes on. */
function meeting(people: number) {
  let go = () => {};
  let here = 0;
  const all = new Promise<void>((resolve) => {
    go = resolve;
  });
  return () => {
    here += 1;
    if (here === people) go();
    return all;
  };
}

describe.skipIf(!adminUrl)("side by side", () => {
  let temp: TempDatabase;
  let db: Database;
  let unit: UnitOfWork<Tx>;
  let a = "";
  let b = "";

  beforeAll(async () => {
    temp = await createTempDatabase(adminUrl as string);
    await migrate({ connectionString: temp.url, dir: MIGRATIONS_DIR });
    db = createDatabase(temp.url);
    unit = makePostgresUnit({
      database: db,
      clock: { now: () => NOW },
      secrets: makeSecrets("a-secret-that-is-only-used-in-this-test"),
    });
  });
  afterAll(async () => {
    await db?.destroy();
    await temp?.drop();
  });
  beforeEach(async () => {
    const company = (name: string) =>
      unit.run(SYSTEM, async (tx) => {
        const market = await tx.wholesale.marketOf("chicago");
        const wish: NewCompany = {
          marketId: market?.id ?? "",
          name,
          kind: "office",
          drinkers: 6,
          sellsItOn: false,
          address: {
            street: "1 N State St",
            unit: null,
            city: "Chicago",
            region: "IL",
            postalCode: "60602",
          },
          at: null,
          deliverNote: null,
          email: "office@example.com",
          phone: null,
          grind: "whole_bean",
        };
        return (await tx.wholesale.addCompany(wish, NOW)).id;
      });
    a = await company("One");
    b = await company("Other");
  });
  const nameOf = (id: string) =>
    unit.look(SYSTEM, async (tx) => (await tx.wholesale.company({ id }))?.name ?? "gone");

  it("does not let a look change anything", async () => {
    await expect(
      withLook(db, SYSTEM, (trx) => trx.updateTable("company").set({ name: "Changed" }).execute()),
    ).rejects.toThrow("read-only transaction");
    await expect(unit.look(SYSTEM, (tx) => tx.wholesale.saveCompany(a, { name: "Changed" }))).rejects.toThrow(
      "read-only transaction",
    );
    expect(await nameOf(a)).toBe("One");
  });

  it("shows a page while somebody changes the same row, as it was before", async () => {
    await unit.run(SYSTEM, async (tx) => {
      await tx.wholesale.company({ id: a });
      await tx.wholesale.saveCompany(a, { name: "Changed" });
      // A lock would wait here until this change is over, and this change waits for the page.
      expect(await nameOf(a)).toBe("One");
      // The same for a lock in a query that is typed by hand.
      const { rows } = await withLook(db, SYSTEM, (trx) =>
        sql<{ name: string }>`select c.name from company c where c.id = ${a}::uuid for update of c`.execute(
          trx,
        ),
      );
      expect(rows).toEqual([{ name: "One" }]);
    });
    expect(await nameOf(a)).toBe("Changed");
  });

  it("holds nobody up who changes something while a page is read", async () => {
    await unit.look(SYSTEM, async (tx) => {
      await tx.wholesale.company({ id: a });
      await unit.run(SYSTEM, (other) => other.wholesale.saveCompany(a, { name: "Changed" }));
    });
    expect(await nameOf(a)).toBe("Changed");
  });

  it("begins again when two changes wait for each other, and both happen once", async () => {
    const meet = meeting(2);
    let begun = 0;
    const both = (first: string, second: string, word: string) =>
      unit.run(SYSTEM, async (tx) => {
        begun += 1;
        const one = await tx.wholesale.company({ id: first });
        // Only the first time. Whoever begins again finds the other one gone.
        if (begun <= 2) await meet();
        const two = await tx.wholesale.company({ id: second });
        await tx.wholesale.saveCompany(first, { name: `${one?.name} ${word}` });
        await tx.wholesale.saveCompany(second, { name: `${two?.name} ${word}` });
      });
    await Promise.all([both(a, b, "x"), both(b, a, "y")]);
    expect(begun).toBe(3);
    const names = [await nameOf(a), await nameOf(b)];
    expect(names.map((n) => n.split(" ").sort())).toEqual([
      ["One", "x", "y"],
      ["Other", "x", "y"],
    ]);
  });

  it("does not try again what failed for another reason", async () => {
    let begun = 0;
    await expect(
      unit.run(SYSTEM, async (tx) => {
        begun += 1;
        await tx.wholesale.saveCompany(a, { name: "Changed" });
        throw new Error("no");
      }),
    ).rejects.toThrow("no");
    expect(begun).toBe(1);
    expect(await nameOf(a)).toBe("One");
  });

  it("asks once more when a row is suddenly not theirs, and a wrong policy stays a mistake", async () => {
    const no = Object.assign(new Error("new row violates row-level security policy"), { code: "42501" });
    let begun = 0;
    const tick = (isGone: boolean) =>
      unit.run(SYSTEM, async () => {
        begun += 1;
        if (isGone && begun > 1) throw new NotFound("roastery");
        throw no;
      });
    // They were taken off the team between the question and the answer.
    await expect(tick(true)).rejects.toThrow(NotFound);
    expect(begun).toBe(2);
    begun = 0;
    await expect(tick(false)).rejects.toThrow("row-level security");
    expect(begun).toBe(2);
  });

  it("holds the company of a bill before the bill, so that nobody waits in a circle", async () => {
    const due = { month: "2027-04", dueOn: plainDate("2027-05-01"), at: NOW };
    const bill = await unit.run(SYSTEM, (tx) =>
      tx.wholesale.collecting({ companyId: a, shopId: null, ...due }),
    );
    const meet = meeting(2);
    let begun = 0;
    await Promise.all([
      unit.run(SYSTEM, async (tx) => {
        begun += 1;
        await tx.wholesale.company({ id: a });
        await meet();
        // Long enough for the other one to stand at the door.
        await new Promise((r) => setTimeout(r, 100));
        await tx.wholesale.bill({ id: bill });
        await tx.wholesale.saveBill(bill, { reminders: 1 });
      }),
      unit.run(SYSTEM, async (tx) => {
        begun += 1;
        await meet();
        const seen = await tx.wholesale.bill({ id: bill });
        await tx.wholesale.company({ id: a });
        await tx.wholesale.saveBill(bill, { reminders: (seen?.reminders ?? 0) + 1 });
      }),
    ]);
    expect(begun).toBe(2);
    expect((await unit.look(SYSTEM, (tx) => tx.wholesale.bill({ id: bill })))?.reminders).toBe(2);
  });
});
