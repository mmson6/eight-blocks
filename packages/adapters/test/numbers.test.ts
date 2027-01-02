import { HANDLING, STEPS, TREATMENT } from "@eightblocks/core";
import { createTempDatabase, ensureApiLogin, MIGRATIONS_DIR, type TempDatabase } from "@eightblocks/testing";
import { type RawBuilder, sql } from "kysely";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { type Actor, createDatabase, type Database, migrate, withActor } from "../src";
import { accountsFor } from "./accounts";

// Who sees a roastery's numbers, and what goes wrong with orders (docs/NUMBERS.md, docs/PROBLEMS.md).
const adminUrl = process.env.DATABASE_URL;
const ANA = "user_ana"; // customer
const OLA = "user_ola"; // owner of X
const SAM = "user_sam"; // staff at X
const KIM = "user_kim"; // accountant of X
const MEG = "user_meg"; // manager at X
const YUN = "user_yun"; // owner of Y
const system: Actor = { kind: "system" };
const visitor: Actor = { kind: "visitor" };
const numbers: Actor = { kind: "numbers" };
const user = (userId: string): Actor => ({ kind: "user", userId });

const NUMBER_TABLES = [
  "bank_line",
  "business_file",
  "connection",
  "numbers_setting",
  "place_rate",
  "coffee_not_sold",
  "supplier",
  "green_lot",
  "coffee_made_of",
  "bag_cost",
  "coffee_loss",
  "green_purchase",
  "green_count",
  "roasted_count",
  "roast_batch",
  "sales_total",
  "own_customer",
  "imported_order",
  "imported_order_line",
  "wholesale_customer",
  "wholesale_taxed",
  "regular_message",
  "receipt",
  "regular_cost",
  "expense",
  "payee_memory",
  "bank_balance",
  "tax_filing",
  "tax_aside",
  "tax_year",
  "calendar_feed",
  "plan_event",
  "timeline_note",
  "goal",
  "month_note",
  "weekly_review",
  "review_step",
  "own_problem",
] as const;

describe.skipIf(!adminUrl)("numbers and problems", () => {
  let temp: TempDatabase;
  let db: Database;
  const id: Record<string, string> = {};
  const rows = <R>(actor: Actor, query: RawBuilder<R>) =>
    withActor(db, actor, async (trx) => (await query.execute(trx)).rows);
  const affected = (actor: Actor, query: RawBuilder<unknown>) =>
    withActor(db, actor, async (trx) => Number((await query.execute(trx)).numAffectedRows ?? 0));

  beforeAll(async () => {
    temp = await createTempDatabase(adminUrl as string);
    await migrate({ connectionString: temp.url, dir: MIGRATIONS_DIR });
    const owner = new pg.Client({ connectionString: temp.url });
    await owner.connect();
    await accountsFor(owner, ANA, OLA, SAM, KIM, YUN, MEG, "user_new");
    const one = async (text: string, values: unknown[] = []) =>
      (await owner.query(text, values)).rows[0].id as string;
    try {
      const market = await one("select id from market where slug = 'chicago'");
      const roastery = (slug: string) =>
        one(
          "insert into roastery (market_id, timezone, slug, name, status) values ($1,'America/Chicago',$2,$2,'active') returning id",
          [market, slug],
        );
      id.x = await roastery("x-roasters");
      id.y = await roastery("y-roasters");
      await owner.query(
        `insert into roastery_member (roastery_id, user_id, role)
         values ($1,$2,'owner'), ($1,$3,'staff'), ($1,$4,'accountant'), ($5,$6,'owner'), ($1,$7,'manager')`,
        [id.x, OLA, SAM, KIM, id.y, YUN, MEG],
      );
      const coffee = (roasteryId: string | undefined, slug: string) =>
        one(
          "insert into product (roastery_id, slug, name, status, flavor_family) values ($1,$2,$2,'published','bold_dark') returning id",
          [roasteryId, slug],
        );
      id.house = await coffee(id.x, "house");
      id.other = await coffee(id.y, "other");
      id.bag = await one(
        "insert into product_variant (product_id, size_label, grams, price_cents) values ($1,'12 oz',340,1800) returning id",
        [id.house],
      );
      const lot = (roasteryId: string | undefined, name: string) =>
        one("insert into green_lot (roastery_id, name) values ($1,$2) returning id", [roasteryId, name]);
      id.brazil = await lot(id.x, "Brazil");
      id.sumatra = await lot(id.x, "Sumatra");
      id.theirs = await lot(id.y, "Kenya");
      id.checkout = await one(
        "insert into checkout (user_id, customer_id, status, total_cents) values ($1, (select id from customer where user_id = $1), 'paid', 1800) returning id",
        [ANA],
      );
      id.order = await one(
        `insert into orders (checkout_id, roastery_id, number, fulfillment, pickup_name, subtotal_cents, tax_cents, tax_rate_bps, total_cents,
                             acquisition, order_seq, fee_bps, fee_cents, fee_snapshot, status, placed_at, fulfilled_at)
         values ($1,$2,'EB-1','pickup','Ana V.',1800,27,150,1827,'platform','repeat',1000,180,'{}','fulfilled','2027-03-31 21:00-05','2027-04-08 10:00-05')
         returning id`,
        [id.checkout, id.x],
      );
      await owner.query(
        "insert into order_transfer (order_id, roastery_id, amount_cents, card_fee_cents, released_at) values ($1,$2,1538,82,'2027-04-08 10:00-05')",
        [id.order, id.x],
      );
      id.item = await one(
        "insert into order_item (order_id, product_variant_id, name_snapshot, unit_price_cents, quantity) values ($1,$2,'House',1800,1) returning id",
        [id.order, id.bag],
      );
      await owner.query(
        "insert into expense (roastery_id, paid_on, paid_to, category, amount_cents, added_by) values ($1,'2027-04-01','Landlord','rent',240000,$2)",
        [id.x, OLA],
      );
      await owner.query(
        "insert into weekly_review (roastery_id, week_start, numbers) values ($1,'2027-04-05','{\"kept\":100700}')",
        [id.x],
      );
    } finally {
      await owner.end();
    }
    db = createDatabase(await ensureApiLogin(adminUrl as string, temp.url));
  }, 60_000);

  afterAll(async () => {
    await db?.destroy();
    await temp?.drop();
  });

  describe("the table of roles in docs/OWNERS.md", () => {
    class Undo extends Error {
      constructor(readonly worked: boolean) {
        super("undo");
      }
    }
    // Tries it as that person and takes it back. Seeing or changing nothing counts as refused.
    const can = async (who: string, what: RawBuilder<unknown>): Promise<boolean> => {
      try {
        return await withActor(db, user(who), async (trx) => {
          const result = await what.execute(trx);
          throw new Undo(result.rows.length > 0 || Number(result.numAffectedRows ?? 0) > 0);
        });
      } catch (error) {
        if (error instanceof Undo) return error.worked;
        if (/permission denied|row-level security|Only an owner can change/.test(String(error))) return false;
        throw error;
      }
    };
    const team = { owner: OLA, manager: MEG, staff: SAM, accountant: KIM };
    const everyone = ["owner", "manager", "staff"];
    const lead = ["owner", "manager"];
    const books = ["owner", "manager", "accountant"];
    const by = sql`current_setting('app.user_id')`;

    it.each<[string, string[], () => RawBuilder<unknown>]>([
      ["read orders with their names", everyone, () => sql`select pickup_name from orders`],
      [
        "move an order along",
        everyone,
        () => sql`update orders set updated_at = now() where id = ${id.order}`,
      ],
      [
        "mark a coffee sold out",
        everyone,
        () => sql`update product set sale_state = 'sold_out' where id = ${id.house}`,
      ],
      [
        "add ready bags",
        everyone,
        () =>
          sql`update product_variant set ready_quantity = 3, ready_roasted_on = '2027-04-13' where id = ${id.bag}`,
      ],
      [
        "weigh a batch",
        everyone,
        () => sql`insert into roast_batch (roastery_id, product_id, roasted_at, green_lb, roasted_lb, weighed_by)
                  values (${id.x}, ${id.house}, now(), 23.4, 19.1, ${by})`,
      ],
      [
        "count green coffee",
        everyone,
        () =>
          sql`insert into green_count (roastery_id, green_lot_id, pounds, counted_by) values (${id.x}, ${id.brazil}, 90, ${by})`,
      ],
      ["change a price", lead, () => sql`update product_variant set price_cents = 1900 where id = ${id.bag}`],
      ["rename a coffee", lead, () => sql`update product set name = 'New' where id = ${id.house}`],
      [
        "add a coffee",
        lead,
        () => sql`insert into product (roastery_id, slug, name) values (${id.x}, 'new', 'New')`,
      ],
      [
        "add a roast day",
        lead,
        () =>
          sql`insert into roast_schedule (roastery_id, weekday, cutoff_local) values (${id.x}, 5, '18:00')`,
      ],
      ["change the page", lead, () => sql`update roastery set story = 'We roast.' where id = ${id.x}`],
      ["read the costs", books, () => sql`select amount_cents from expense`],
      ["read what was paid out", books, () => sql`select amount_cents from order_transfer`],
      [
        "add a cost",
        lead,
        () => sql`insert into expense (roastery_id, paid_on, paid_to, category, amount_cents, added_by)
                  values (${id.x}, '2027-04-02', 'Repair', 'repairs', 100, ${by})`,
      ],
      [
        "add somebody to the team",
        ["owner"],
        () =>
          sql`insert into roastery_member (roastery_id, user_id, role) values (${id.x}, 'user_new', 'staff')`,
      ],
      ["remove somebody", ["owner"], () => sql`delete from roastery_member where user_id = ${KIM}`],
      [
        "let us look",
        ["owner"],
        () =>
          sql`insert into support_access (roastery_id, granted_by, until_at) values (${id.x}, ${by}, now() + interval '1 hour')`,
      ],
    ])("%s: %j", async (_what, allowed, what) => {
      const worked: string[] = [];
      for (const [role, who] of Object.entries(team)) if (await can(who, what())) worked.push(role);
      expect(worked).toEqual(allowed);
      expect(await can(YUN, what())).toBe(false);
    });
  });

  describe("who sees a roastery's numbers", () => {
    it("owner and accountant do; staff, other roasteries and visitors do not", async () => {
      expect(await rows(user(OLA), sql`select id from expense`)).toHaveLength(1);
      expect(await rows(user(KIM), sql`select id from expense`)).toHaveLength(1);
      expect(await rows(user(SAM), sql`select id from expense`)).toHaveLength(0);
      expect(await rows(user(YUN), sql`select id from expense`)).toHaveLength(0);
      expect(await rows(visitor, sql`select id from expense`)).toHaveLength(0);
    });

    it("our own code and admin pages have no right on any of these tables", async () => {
      for (const table of NUMBER_TABLES) {
        await expect(rows(system, sql`select 1 from ${sql.table(table)}`), table).rejects.toThrow(
          /permission denied/,
        );
      }
    });

    it("and that list has every table our own code cannot open", async () => {
      const closed = await rows(
        system,
        sql<{ t: string }>`select c.relname as t from pg_class c
            where c.relnamespace = 'public'::regnamespace and c.relkind = 'r' and c.relname <> 'schema_migration'
              and not has_table_privilege('eb_system', c.oid, 'select')`,
      );
      // The tables of the sign-in library are closed too: only its own connection reads codes and sessions.
      const signIn = closed.map((r) => r.t).filter((t) => t.startsWith("auth_"));
      expect(signIn).toContain("auth_verification");
      expect(
        closed
          .map((r) => r.t)
          .filter((t) => !t.startsWith("auth_"))
          .sort(),
      ).toEqual([...NUMBER_TABLES].sort());
    });

    it("we can look only while an owner lets us, and only look", async () => {
      const support: Actor = { kind: "support", roasteryId: id.x as string };
      expect(await rows(support, sql`select id from expense`)).toHaveLength(0);
      // Neither our code nor staff can open the door.
      const open = (who: string, hours = 8) =>
        sql`insert into support_access (roastery_id, granted_by, until_at)
            values (${id.x}, ${who}, now() + ${hours} * interval '1 hour')`;
      await expect(rows(system, open("mike"))).rejects.toThrow(/permission denied/);
      await expect(rows(user(SAM), open(SAM))).rejects.toThrow(/row-level security/);
      // "Until tonight" is what the owner reads, so a week is refused.
      await expect(rows(user(OLA), open(OLA, 48))).rejects.toThrow(/support_access_check/);

      await rows(user(OLA), open(OLA));
      expect(await rows(support, sql`select id from expense`)).toHaveLength(1);
      expect(await affected(support, sql`update expense set amount_cents = 1`)).toBe(0);
      expect(await rows(support, sql`select id from orders`)).toHaveLength(0);
      expect(
        await rows({ kind: "support", roasteryId: id.y as string }, sql`select id from expense`),
      ).toHaveLength(0);

      await rows(user(OLA), sql`update support_access set revoked_at = now()`);
      expect(await rows(support, sql`select id from expense`)).toHaveLength(0);
    });

    it("staff see the Monday review only when the owner switches it on", async () => {
      expect(await rows(user(SAM), sql`select numbers from weekly_review`)).toHaveLength(0);
      await rows(user(OLA), sql`update roastery_member set sees_review = true where user_id = ${SAM}`);
      expect(await rows(user(SAM), sql`select numbers from weekly_review`)).toHaveLength(1);
      expect(await rows(user(SAM), sql`select id from expense`)).toHaveLength(0);
    });

    it("the nightly job sees amounts, never a name", async () => {
      expect(await rows(numbers, sql`select subtotal_cents from orders`)).toHaveLength(1);
      for (const column of ["pickup_name", "ship_to"]) {
        await expect(rows(numbers, sql`select ${sql.ref(column)} from orders`), column).rejects.toThrow(
          /permission denied/,
        );
      }
      await expect(rows(numbers, sql`select email from customer`)).rejects.toThrow(/permission denied/);
      await expect(rows(numbers, sql`select email from own_customer`)).rejects.toThrow(/permission denied/);
      // The lines of a file from a store have names in them. That one waits is all the job has to know.
      expect(await rows(numbers, sql`select id, place from business_file`)).toBeDefined();
      await expect(rows(numbers, sql`select sheet from business_file`)).rejects.toThrow(/permission denied/);
      await expect(rows(numbers, sql`select description from bank_line`)).rejects.toThrow(
        /permission denied/,
      );
      await expect(rows(numbers, sql`update expense set amount_cents = 1`)).rejects.toThrow(
        /permission denied/,
      );
    });

    it("a store is connected by an owner, and its key is for nobody who signs in", async () => {
      const connect = (who: string, by: string) =>
        rows(
          user(who),
          sql<{
            id: string;
          }>`insert into connection (roastery_id, source, external_id, name, places, starts_on, connected_by, connected_at)
              values (${id.x}, 'shopify', ${`${who}.example`}, 'x', '{website}', '2027-04-01', ${by}, now()) returning id`,
        );
      await expect(connect(SAM, SAM)).rejects.toThrow(/row-level security/);
      // Everything is read with the rights of this person, so nobody signs for somebody else.
      await expect(connect(OLA, SAM)).rejects.toThrow(/row-level security/);
      const [row] = await connect(OLA, OLA);
      await rows(system, sql`insert into connection_key values (${row?.id}, 'closed', now())`);
      for (const actor of [user(OLA), numbers])
        await expect(rows(actor, sql`select sealed from connection_key`)).rejects.toThrow(
          /permission denied/,
        );
      expect(await rows(user(KIM), sql`select id from connection`)).toHaveLength(1);
      expect(await rows(user(SAM), sql`select id from connection`)).toHaveLength(0);
      expect(await rows(user(YUN), sql`select id from connection`)).toHaveLength(0);
      // The job writes down that one is silent, and changes nothing else.
      await rows(numbers, sql`update connection set trouble = 'silent', trouble_since = now()`);
      await expect(rows(numbers, sql`update connection set takes_people = true`)).rejects.toThrow(
        /permission denied/,
      );
    });

    it("an accountant gets the amounts of our orders without the people", async () => {
      const list = sql`select number, subtotal_cents, fee_cents from app_order_amounts(${id.x}, '2027-04-05', '2027-04-11')`;
      expect(await rows(user(KIM), list)).toEqual([{ number: "EB-1", subtotal_cents: 1800, fee_cents: 180 }]);
      expect(await rows(user(OLA), list)).toHaveLength(1);
      expect(await rows(user(SAM), list)).toHaveLength(0);
      expect(await rows(user(YUN), list)).toHaveLength(0);
      const bags = sql`select name, grams, quantity from app_order_bags(${id.x}, '2027-04-05', '2027-04-11')`;
      expect(await rows(user(KIM), bags)).toEqual([{ name: "House", grams: 340, quantity: 1 }]);
      // Who was brought here by the shop has a name, for whoever may write to them: not for the books, for none of us, and for no job.
      await rows(system, sql`update orders set acquisition = 'roastery' where id = ${id.order}`);
      const people = sql`select name from app_order_people(${id.x}, '2027-04-01')`;
      expect(await rows(user(MEG), people)).toEqual([{ name: "Ana V." }]);
      for (const who of [user(KIM), numbers]) expect(await rows(who, people)).toEqual([{ name: null }]);
      await rows(system, sql`update orders set acquisition = 'platform' where id = ${id.order}`);
    });

    it("a test order costs nothing, touches no money, and is in no number", async () => {
      const test = (fee: number) =>
        rows(
          system,
          sql<{
            id: string;
          }>`insert into orders (checkout_id, roastery_id, part, number, fulfillment, subtotal_cents, tax_cents, tax_rate_bps, total_cents,
                                 acquisition, order_seq, fee_bps, fee_cents, fee_snapshot, status, placed_at, is_test)
             values (${id.checkout}, ${id.x}, 9, 'TEST-1', 'pickup', 2200, 33, 150, 2233, 'roastery', 'first', 0, ${fee}, '{}',
                     'placed', '2027-04-08 10:00-05', true) returning id`,
        );
      await expect(test(550)).rejects.toThrow(/orders_test_is_free/);
      const [order] = await test(0);
      expect(await rows(user(SAM), sql`select is_test from orders where number = 'TEST-1'`)).toEqual([
        { is_test: true },
      ]);
      const money = [
        sql`insert into order_transfer (order_id, roastery_id, amount_cents, card_fee_cents) values (${order?.id}, ${id.x}, 1, 0)`,
        sql`insert into refund (order_id, amount_cents, undoes_sale, coffee_cents, reason, statement_by, created_by) values (${order?.id}, 1, false, 1, 'goodwill', '2027-05-10', 'rule')`,
        sql`insert into shipment (order_id, service, label_ref, postage_cents, postage_paid_by) values (${order?.id}, 'ground', 'label-1', 550, 'customer')`,
        sql`insert into problem_report (order_id, reason, wants, amount_cents) values (${order?.id}, 'wrong_grind', 'new_bag', 0)`,
        sql`insert into postage_payment (order_id, because, ship_to, amount_cents) values (${order?.id}, 'ship_instead', '{}', 550)`,
      ];
      for (const attempt of money)
        await expect(rows(system, attempt)).rejects.toThrow(/A test order has (no|only) /);
      const paid = sql`select number from app_order_amounts(${id.x}, '2027-04-08', '2027-04-08', 'paid')`;
      expect(await rows(user(KIM), paid)).toEqual([]);
      expect(await rows(numbers, sql`select id from orders where number = 'TEST-1'`)).toEqual([]);
      await rows(system, sql`delete from orders where number = 'TEST-1'`);
    });

    it("an order paid in March and handed over in April is March for the state, April for the review", async () => {
      const inMonth = (from: string, to: string, by: string) =>
        rows(
          user(KIM),
          sql`select ordered_on::text, handed_over_on::text, tax_filed_by from app_order_amounts(${id.x}, ${from}, ${to}, ${by})`,
        );
      const order = { ordered_on: "2027-03-31", handed_over_on: "2027-04-08", tax_filed_by: "roastery" };
      expect(await inMonth("2027-03-01", "2027-03-31", "paid")).toEqual([order]);
      expect(await inMonth("2027-03-01", "2027-03-31", "handed_over")).toEqual([]);
      expect(await inMonth("2027-04-01", "2027-04-30", "handed_over")).toEqual([order]);
    });

    it("a refund takes off the coffee on its own day, and only when the shop gave it back", async () => {
      const refund = (undoes: boolean, at: string, feesBack = undoes) =>
        sql`insert into refund (order_id, amount_cents, undoes_sale, coffee_cents, tax_cents, fee_back_cents, card_fee_back_cents,
                                reason, statement_by, created_by, created_at)
            values (${id.order}, 1827, ${undoes}, 1800, 27, ${feesBack ? 180 : 0}, ${feesBack ? 82 : 0},
                    'problem', '2027-05-10', 'rule', ${at})`;
      const undone = (who: string, from: string, to: string, by: string) =>
        rows(
          user(who),
          sql`select on_day::text, coffee_cents, tax_cents, fee_back_cents, card_fee_back_cents
              from app_order_refunds(${id.x}, ${from}, ${to}, ${by})`,
        );
      // When we pay, the shop keeps its money. So there is nothing to give back to it either.
      await expect(rows(system, refund(false, "2027-04-20 12:00-05", true))).rejects.toThrow(
        /refund_fees_back/,
      );
      await rows(system, refund(false, "2027-04-20 12:00-05")); // our own money: the sale stays
      expect(await undone(KIM, "2027-04-01", "2027-04-30", "paid")).toEqual([]);
      await rows(system, sql`delete from refund where order_id = ${id.order}`);
      await rows(system, refund(true, "2027-04-02 12:00-05")); // before it was handed over
      expect(await undone(KIM, "2027-04-01", "2027-04-30", "handed_over")).toEqual([]);
      // 18.00 - 1.80 - 0.82 = 15.38 leaves the payout, which is what the shop had got for this order.
      const day = {
        on_day: "2027-04-02",
        coffee_cents: 1800,
        tax_cents: 27,
        fee_back_cents: 180,
        card_fee_back_cents: 82,
      };
      expect(await undone(KIM, "2027-04-01", "2027-04-30", "paid")).toEqual([day]);
      expect(await undone(YUN, "2027-04-01", "2027-04-30", "paid")).toEqual([]);
      // The card is closed, and we pay the customer another way. The sale is undone all the same.
      await rows(
        system,
        sql`update refund set status = 'failed', came_back_at = '2027-04-09' where order_id = ${id.order}`,
      );
      expect(await undone(KIM, "2027-04-01", "2027-04-30", "paid")).toEqual([day]);
      await rows(system, sql`delete from refund where order_id = ${id.order}`);
    });

    it("a new bag counts as what the shop gets for it, and is not on the state's form", async () => {
      const [report] = await rows(
        system,
        sql<{ id: string }>`insert into problem_report (order_id, order_item_id, reason, wants, amount_cents)
                            values (${id.order}, ${id.item}, 'late', 'new_bag', 1827) returning id`,
      );
      const newBag = async (on: string, shopGets: number) => {
        const [order] = await rows(
          system,
          sql<{
            id: string;
          }>`insert into orders (checkout_id, roastery_id, part, number, fulfillment, subtotal_cents, total_cents,
                                acquisition, order_seq, fee_bps, fee_cents, fee_snapshot, status, placed_at, fulfilled_at,
                                replaces_order_id, replaces_report_id, new_bag_on)
                              values (${id.checkout}, ${id.x}, 2, 'EB-1-B', 'pickup', 0, 0, 'platform', 'repeat', 0, 0, '{}',
                                'fulfilled', '2027-04-12 09:00-05', '2027-04-16 10:00-05', ${id.order}, ${report?.id}, ${on})
                              returning id`,
        );
        await rows(
          system,
          sql`insert into order_item (order_id, product_variant_id, name_snapshot, unit_price_cents, quantity)
              values (${order?.id}, ${id.bag}, 'House', 1800, 1)`,
        );
        await rows(
          system,
          sql`insert into order_transfer (order_id, roastery_id, amount_cents, card_fee_cents, released_at)
              values (${order?.id}, ${id.x}, ${shopGets}, 0, '2027-04-16 10:00-05')`,
        );
        return async () => {
          await rows(system, sql`delete from order_transfer where order_id = ${order?.id}`);
          await rows(system, sql`delete from orders where id = ${order?.id}`);
        };
      };
      const week = (by: string) =>
        rows(
          user(KIM),
          sql`select a.number, a.subtotal_cents, a.fee_cents, a.new_bag, b.unit_price_cents
              from app_order_amounts(${id.x}, '2027-04-12', '2027-04-18', ${by}) a
              join app_order_bags(${id.x}, '2027-04-12', '2027-04-18', ${by}) b on b.order_id = a.order_id`,
        );
      const line = { number: "EB-1-B", new_bag: true };
      // The mail lost the first one: we buy the second at the shop's price.
      let undo = await newBag("platform", 1800);
      expect(await week("handed_over")).toEqual([
        { ...line, subtotal_cents: 1800, fee_cents: 0, unit_price_cents: 1800 },
      ]);
      expect(await week("paid")).toEqual([]);
      await undo();
      // The shop ground it wrong: it sells nothing, and gets our commission on the first bag back.
      undo = await newBag("roastery", 180);
      expect(await week("handed_over")).toEqual([
        { ...line, subtotal_cents: 0, fee_cents: -180, unit_price_cents: 0 },
      ]);
      await undo();
      await rows(system, sql`delete from problem_report where id = ${report?.id}`);
    });
  });

  describe("numbers that stay right", () => {
    it("staff weigh a batch in their own name and see no price", async () => {
      const weigh = (who: string, roasted: number) =>
        rows(
          user(SAM),
          sql`insert into roast_batch (roastery_id, product_id, roasted_at, green_lb, roasted_lb, weighed_by)
              values (${id.x}, ${id.house}, now(), 23.4, ${roasted}, ${who})`,
        );
      await weigh(SAM, 19.1);
      await expect(weigh(OLA, 19.1)).rejects.toThrow(/row-level security/);
      await expect(weigh(SAM, 25)).rejects.toThrow(/roast_batch_check/); // more out than in
      expect(await rows(user(SAM), sql`select id from green_purchase`)).toHaveLength(0);
    });

    it("the parts of a blend add up to the whole", async () => {
      const blend = (brazil: number, sumatra: number) =>
        withActor(db, user(OLA), async (trx) => {
          await sql`delete from coffee_made_of where product_id = ${id.house}`.execute(trx);
          await sql`insert into coffee_made_of (product_id, green_lot_id, roastery_id, share_bps)
                    values (${id.house}, ${id.brazil}, ${id.x}, ${brazil}), (${id.house}, ${id.sumatra}, ${id.x}, ${sumatra})`.execute(
            trx,
          );
        });
      await blend(6000, 4000);
      await expect(blend(6000, 3000)).rejects.toThrow(/add up to 100 percent, not to 90/);
    });

    it("nothing can point at another roastery's coffee or green", async () => {
      await expect(
        rows(
          user(OLA),
          sql`insert into green_purchase (roastery_id, green_lot_id, pounds, cents_per_lb, arrived_on, added_by)
              values (${id.x}, ${id.theirs}, 132, 500, '2027-04-01', ${OLA})`,
        ),
      ).rejects.toThrow(/belongs to another roastery/);
      await expect(
        rows(
          user(OLA),
          sql`insert into coffee_loss (product_id, roastery_id, loss_bps) values (${id.other}, ${id.x}, 1500)`,
        ),
      ).rejects.toThrow(/belongs to another roastery/);
    });

    it("a day is counted once, and the same file twice does not count twice", async () => {
      const typed = (from: string, to: string) =>
        rows(
          user(OLA),
          sql`insert into sales_total (roastery_id, place, starts_on, ends_on, amount_cents, typed_by)
              values (${id.x}, 'counter', ${from}, ${to}, 144400, ${OLA})`,
        );
      await typed("2027-04-05", "2027-04-11");
      await expect(typed("2027-04-11", "2027-04-17")).rejects.toThrow(/no_overlap/);
      await typed("2027-04-12", "2027-04-18");

      const file = () =>
        affected(
          user(OLA),
          sql`insert into imported_order (roastery_id, place, external_id, sold_at, amount_cents)
              values (${id.x}, 'website', '#2291', now(), 4400) on conflict do nothing`,
        );
      expect(await file()).toBe(1);
      expect(await file()).toBe(0);
    });

    it("a regular hears from the shop after a yes, once in 90 days, and never after a stop", async () => {
      const person = (email: string, mayWrite: boolean) =>
        rows(
          user(OLA),
          sql<{ id: string }>`insert into own_customer (roastery_id, email, may_write)
                              values (${id.x}, ${email}, ${mayWrite}) returning id`,
        );
      const nora = await person("nora@example.com", true);
      const tim = await person("tim@example.com", false);
      const write = (customer: string | undefined, hash: string) =>
        rows(
          user(OLA),
          sql`insert into regular_message (roastery_id, own_customer_id, email_hash, body, sent_by)
              values (${id.x}, ${customer}, ${hash}, 'We roast Guji again on Tuesday.', ${OLA})`,
        );
      await expect(write(tim[0]?.id, "tim")).rejects.toThrow(/never allowed/);
      await write(nora[0]?.id, "nora");
      await expect(write(nora[0]?.id, "nora")).rejects.toThrow(/one message in 90 days/);
      await expect(rows(user(OLA), sql`delete from regular_message`)).rejects.toThrow(/permission denied/);
      const ben = await person("ben@example.com", true);
      await rows(
        system,
        sql`insert into email_off (email_hash, topic, roastery_id) values ('ben', 'from_roaster', ${id.x})`,
      );
      await expect(write(ben[0]?.id, "ben")).rejects.toThrow(/said stop/);
    });

    it("a resale certificate has a day, and what an office drank belongs to one shop and one return", async () => {
      const buyer = (roastery: string | undefined, who: string, name: string, more = sql``, values = sql``) =>
        rows(
          user(who),
          sql<{ id: string }>`insert into wholesale_customer (roastery_id, name ${more})
                              values (${roastery}, ${name} ${values}) returning id`,
        );
      const have = sql`, resale_certificate`;
      await expect(buyer(id.x, OLA, "Oak Table", have, sql`, 'have'`)).rejects.toThrow(
        /certificate_has_a_date/,
      );
      await buyer(id.x, OLA, "Oak Table");
      const office = await buyer(id.x, OLA, "Fullerton Studio", sql`, sells_it_on`, sql`, false`);
      const drank = (who: string, roastery: string | undefined) =>
        rows(
          user(who),
          sql`insert into wholesale_taxed (wholesale_customer_id, roastery_id, period_start, amount_cents, typed_by)
              values (${office[0]?.id}, ${roastery}, '2027-01-01', 37200, ${who})`,
        );
      await drank(OLA, id.x);
      await expect(drank(OLA, id.x)).rejects.toThrow(/wholesale_taxed_pkey/); // one number for one return
      await expect(drank(YUN, id.y)).rejects.toThrow(/belongs to another roastery/);
      expect(await rows(user(KIM), sql`select amount_cents from wholesale_taxed`)).toEqual([
        { amount_cents: 37200 },
      ]);
    });

    it("a review stays as it was read; a late file makes a new edition", async () => {
      await expect(rows(numbers, sql`update weekly_review set numbers = '{}'`)).rejects.toThrow(
        /permission denied/,
      );
      await rows(
        numbers,
        sql`insert into weekly_review (roastery_id, week_start, edition, numbers) values (${id.x}, '2027-04-05', 2, '{"kept":101200}')`,
      );
      expect(await rows(user(OLA), sql`select edition from weekly_review order by edition`)).toHaveLength(2);
      await expect(
        rows(
          numbers,
          sql`insert into weekly_review (roastery_id, week_start, numbers) values (${id.x}, '2027-04-06', '{}')`,
        ),
      ).rejects.toThrow(/week_start/); // a week starts on a Monday
    });

    it("the job may announce a review, and cannot put an amount into the message", async () => {
      const announce = (kind: string, payload: Record<string, unknown>) =>
        rows(numbers, sql`insert into outbox (kind, payload) values (${kind}, ${JSON.stringify(payload)})`);
      await announce("week_ready", { roastery_id: id.x, week: "2027-04-05" });
      for (const payload of [
        { roastery_id: id.x, week: "2027-04-05", kept: 100700 },
        { roastery_id: id.x, week: "2027-04-05", kept: "$1,007" },
        { week: "2027-04-05" },
      ]) {
        await expect(announce("week_ready", payload)).rejects.toThrow(/row-level security/);
      }
      await expect(announce("refund", { roastery_id: id.x })).rejects.toThrow(/row-level security/);
      await expect(rows(numbers, sql`select payload from outbox`)).rejects.toThrow(/permission denied/);
      // Our own code delivers it, and learns only that there is something to send.
      expect(await rows(system, sql`select payload from outbox`)).toEqual([
        { payload: { roastery_id: id.x, week: "2027-04-05" } },
      ]);
    });

    it("the kinds of costs are the ones the sums know, and only things that last have years", async () => {
      const kinds = Object.keys(TREATMENT);
      const spend = (category: string, years: number | null = null) =>
        rows(
          user(OLA),
          sql`insert into expense (roastery_id, paid_on, paid_to, category, amount_cents, lasts_years, added_by)
              values (${id.x}, '2020-01-01', 'Somebody', ${category}, 100, ${years}, ${OLA})`,
        );
      for (const kind of kinds) await spend(kind);
      const list = await rows(
        user(OLA),
        sql<{ d: string }>`select pg_get_constraintdef(oid) as d from pg_constraint
            where conname in ('expense_category_check', 'regular_cost_category_check')`,
      );
      for (const { d } of list) {
        expect([...d.matchAll(/'([a-z_]+)'/g)].map((m) => m[1]).sort()).toEqual([...kinds].sort());
      }
      expect(list).toHaveLength(2);
      await spend("equipment", 10);
      await expect(spend("repairs", 10)).rejects.toThrow(/only_things_last/);
      await rows(user(OLA), sql`delete from expense where paid_on = '2020-01-01'`);
    });

    it("the things the review can ask for are the ones the rule knows", async () => {
      const [list] = await rows(
        user(OLA),
        sql<{
          d: string;
        }>`select pg_get_constraintdef(oid) as d from pg_constraint where conname = 'review_step_kind_check'`,
      );
      expect([...(list?.d ?? "").matchAll(/'([a-z_]+)'/g)].map((m) => m[1]).sort()).toEqual(
        Object.keys(STEPS).sort(),
      );
    });

    it("staff write down coffee that nobody paid for, in their own name", async () => {
      const give = (who: string, actor: string) =>
        rows(
          user(actor),
          sql`insert into coffee_not_sold (roastery_id, product_id, on_date, pounds, because, added_by)
              values (${id.x}, ${id.house}, '2027-04-08', 1.5, 'tasting', ${who})`,
        );
      await give(SAM, SAM);
      await expect(give(OLA, SAM)).rejects.toThrow(/row-level security/);
      await expect(give(YUN, YUN)).rejects.toThrow(/row-level security/);
      expect(await rows(user(KIM), sql`select pounds from coffee_not_sold`)).toHaveLength(1);
      expect(await rows(user(YUN), sql`select pounds from coffee_not_sold`)).toHaveLength(0);
    });

    it("the money for a week and the tax for a quarter are two payouts, each only once", async () => {
      const pay = (kind: string) =>
        rows(
          system,
          sql`insert into payout (roastery_id, kind, period_start, period_end, amount_cents)
              values (${id.x}, ${kind}, '2027-01-01', '2027-03-31', 1110)`,
        );
      await pay("sales_tax");
      await pay("sales");
      await expect(pay("sales_tax")).rejects.toThrow(/payout_once/);
      expect(await rows(user(OLA), sql`select kind from payout order by kind`)).toEqual([
        { kind: "sales" },
        { kind: "sales_tax" },
      ]);
    });

    it("the job never overwrites a loss the owner typed", async () => {
      await rows(
        user(OLA),
        sql`insert into coffee_loss (product_id, roastery_id, loss_bps, comes_from) values (${id.house}, ${id.x}, 1800, 'typed')`,
      );
      expect(
        await affected(numbers, sql`update coffee_loss set loss_bps = 1500, comes_from = 'weighed'`),
      ).toBe(0);
    });

    it("a forwarded invoice waits until a person says yes", async () => {
      const arrives = (status: string) =>
        rows(
          numbers,
          sql`insert into receipt (roastery_id, file_key, came_by, status, keep_until) values (${id.x}, 'k', 'email', ${status}, '2034-04-15')`,
        );
      await arrives("waiting");
      await expect(arrives("used")).rejects.toThrow(/row-level security/);
    });
  });

  describe("problems", () => {
    const report = (reason: string) =>
      rows(
        system,
        sql<{
          id: string;
        }>`insert into problem_report (order_id, order_item_id, product_id, roasted_on, reported_by, reason, wants, amount_cents)
            values (${id.order}, ${id.item}, ${id.house}, '2027-04-08', ${ANA}, ${reason}, 'refund', 1800) returning id`,
      );

    it("knows every kind the rules know, and shows the shop only what the rules allow", async () => {
      const kinds = Object.keys(HANDLING);
      expect(kinds).toHaveLength(23);
      for (const kind of kinds) await report(kind);
      expect(await rows(user(ANA), sql`select reason from problem_report`)).toHaveLength(23);

      const seen = await rows(user(SAM), sql<{ reason: string }>`select reason from problem_report`);
      const allowed = Object.entries(HANDLING).filter(([, h]) => h.roasterySees === "all");
      expect(seen.map((r) => r.reason).sort()).toEqual(allowed.map(([kind]) => kind).sort());
    });

    it("a question to the shop is seen by its team, and answered through us", async () => {
      // The same bag, for the same reason, once at a time. When the first is over it can be said again.
      await expect(report("given_to_someone_else")).rejects.toThrow(/problem_report_open_once_idx/);
      await rows(system, sql`update problem_report set status = 'closed'`);
      const [bag] = await report("given_to_someone_else");
      await rows(
        system,
        sql`insert into shop_question (problem_report_id, roastery_id, answer_by) values (${bag?.id}, ${id.x}, now() + interval '24 hours')`,
      );
      expect(await rows(user(SAM), sql`select id from shop_question`)).toHaveLength(1);
      expect(await rows(user(YUN), sql`select id from shop_question`)).toHaveLength(0);
      await expect(
        rows(user(SAM), sql`update shop_question set answer = 'was_here', answered_at = now()`),
      ).rejects.toThrow(/permission denied/);
    });

    it("a roastery agrees with a decision or disagrees, not both", async () => {
      const [bag] = await report("wrong_grind");
      const say = (what: RawBuilder<unknown>) =>
        rows(system, sql`update problem_report set ${what} where id = ${bag?.id}`);
      await say(sql`roastery_agreed_at = now()`);
      await expect(say(sql`roastery_disagreed_at = now()`)).rejects.toThrow(/problem_report_one_answer/);
    });

    it("a phone number for a safety call is gone when the call is over, and the shop never sees it (3.31)", async () => {
      const [bag] = await report("foreign_object");
      const set = (what: RawBuilder<unknown>) =>
        rows(system, sql`update problem_report set ${what} where id = ${bag?.id}`);
      await set(sql`status = 'calling', call_phone = '+17735550118'`);
      await expect(rows(user(SAM), sql`select call_phone from problem_report`)).rejects.toThrow(
        /permission denied/,
      );
      await expect(set(sql`status = 'approved', decided_at = now()`)).rejects.toThrow(
        /problem_report_phone_only_to_call/,
      );
      await set(sql`status = 'approved', decided_at = now(), call_phone = null`);
    });

    it("a batch that is only too dark is known to its buyers; an unsafe one to everybody", async () => {
      const stop = async (kind: string) => {
        const [s] = await rows(
          system,
          sql<{
            id: string;
          }>`insert into batch_stop (roastery_id, product_id, roasted_on, kind, stopped_by, message, told_at)
              values (${id.x}, ${id.house}, '2027-04-08', ${kind}, 'roastery', 'Sorry', now()) returning id`,
        );
        return s?.id;
      };
      const dark = await stop("quality");
      await rows(
        system,
        sql`insert into batch_stop_order (batch_stop_id, order_id, bags) values (${dark}, ${id.order}, 1)`,
      );
      expect(await rows(visitor, sql`select id from batch_stop`)).toHaveLength(0);
      expect(await rows(user(ANA), sql`select id from batch_stop`)).toHaveLength(1);
      expect(await rows(user(SAM), sql`select id from batch_stop`)).toHaveLength(1);
      await stop("safety");
      expect(await rows(visitor, sql`select id from batch_stop`)).toHaveLength(1);
    });

    it("a set is no roast, so nobody can stop one: each coffee in it is stopped", async () => {
      const [aSet] = await rows(
        system,
        sql<{ id: string }>`insert into product (roastery_id, slug, name, kind, status)
          values (${id.x}, 'two-of-them', 'Two of them', 'set', 'draft') returning id`,
      );
      await expect(
        rows(
          system,
          sql`insert into batch_stop (roastery_id, product_id, roasted_on, kind, stopped_by, message)
              values (${id.x}, ${aSet?.id}, '2027-04-08', 'safety', 'rule', 'mold')`,
        ),
      ).rejects.toThrow(/a set is no roast/);
    });

    it("what the shop still has to do after a stop is ticked by the person who did it", async () => {
      const [stop] = await rows(
        system,
        sql<{ id: string }>`select id from batch_stop where kind = 'quality' limit 1`,
      );
      const tick = (as: string, by: string, step: string, note: string | null = null, shop = id.x) =>
        rows(
          user(as),
          sql`insert into batch_stop_step (batch_stop_id, roastery_id, step, note, done_by) values (${stop?.id}, ${shop}, ${step}, ${note}, ${by})`,
        );
      await tick(SAM, SAM, "shelf");
      await expect(tick(SAM, OLA, "cafes")).rejects.toThrow(/row-level security/);
      await expect(tick(YUN, YUN, "cafes", null, id.y)).rejects.toThrow(/another roastery/);
      await expect(tick(OLA, OLA, "written_down")).rejects.toThrow(/batch_stop_step_check/);
      await tick(OLA, OLA, "written_down", "The second batch ran 40 seconds too long.");
      expect(await rows(user(SAM), sql`select step from batch_stop_step order by step`)).toEqual([
        { step: "shelf" },
        { step: "written_down" },
      ]);
      expect(await rows(user(YUN), sql`select step from batch_stop_step`)).toHaveLength(0);
      expect(await rows(user(ANA), sql`select step from batch_stop_step`)).toHaveLength(0);
    });

    it("the shop reads taste as totals, only from five people on, and one person is one voice", async () => {
      const items = await withActor(db, system, async (trx) => {
        const made: string[] = [];
        for (let i = 0; i < 6; i++) {
          const r = await sql<{
            id: string;
          }>`insert into order_item (order_id, product_variant_id, name_snapshot, unit_price_cents, quantity)
              values (${id.order}, ${id.bag}, 'House', 1800, 1) returning id`.execute(trx);
          made.push(r.rows[0]?.id as string);
        }
        return made;
      });
      const answer = (n: number, who: string, again: boolean, because: string | null = null) =>
        rows(
          system,
          sql`insert into taste_answer (order_item_id, roastery_id, product_id, user_id, again, because, answered_at)
              values (${items[n]}, ${id.x}, ${id.house}, ${who}, ${again}, ${because}, now() + ${n} * interval '1 minute')`,
        );
      const totals = sql`select answers, again, too_dark from app_taste_totals(${id.x})`;
      for (const [n, who] of [ANA, "user_b", "user_c", "user_d"].entries()) await answer(n, who, true);
      // Ana again, after another bag. She is still one of four, and now she says no.
      await answer(4, ANA, false, "too_dark");
      expect(await rows(user(OLA), totals)).toEqual([]);
      await answer(5, "user_e", true);
      expect(await rows(user(OLA), totals)).toEqual([{ answers: 5, again: 4, too_dark: 1 }]);
      expect(await rows(user(YUN), totals)).toEqual([]);
      await expect(rows(user(OLA), sql`select user_id from taste_answer`)).rejects.toThrow(
        /permission denied/,
      );
    });
  });
});
