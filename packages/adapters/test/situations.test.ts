import { CHOICES, type ChoiceKind, type OrderStatus, RULES, whenSilent } from "@eightblocks/core";
import { createTempDatabase, ensureApiLogin, MIGRATIONS_DIR, type TempDatabase } from "@eightblocks/testing";
import { type RawBuilder, sql } from "kysely";
import pg from "pg";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { type Actor, createDatabase, type Database, migrate, withActor } from "../src";
import { freeCode } from "../src/postgres/stores/pickup-code";
import { accountsFor } from "./accounts";

// Situations from docs/FLOWS.md, checked where the database itself must hold the rule.
const adminUrl = process.env.DATABASE_URL;
const ANA = "user_ana"; // customer
const BEN = "user_ben"; // another customer
const OLA = "user_ola"; // owner of roastery X
const SAM = "user_sam"; // staff at roastery X
const YUN = "user_yun"; // owner of roastery Y
const system: Actor = { kind: "system" };
const visitor: Actor = { kind: "visitor" };
const user = (userId: string): Actor => ({ kind: "user", userId });

describe.skipIf(!adminUrl)("situations", () => {
  let temp: TempDatabase;
  let db: Database;
  const id: Record<string, string> = {};
  const rows = <R>(actor: Actor, query: RawBuilder<R>) =>
    withActor(db, actor, async (trx) => (await query.execute(trx)).rows);
  const affected = (actor: Actor, query: RawBuilder<unknown>) =>
    withActor(db, actor, async (trx) => Number((await query.execute(trx)).numAffectedRows ?? 0));
  // Two windows, two transactions, both open at the same time.
  const race = async (first: RawBuilder<unknown>, second = first, who: Actor = system) => {
    const one = (what: RawBuilder<unknown>) =>
      withActor(db, who, async (trx) => {
        const done = await what.execute(trx);
        await sql`select pg_sleep(0.05)`.execute(trx);
        return done;
      });
    const both = await Promise.allSettled([one(first), one(second)]);
    const lost = both.flatMap((window) => (window.status === "rejected" ? [String(window.reason)] : []));
    return { won: both.length - lost.length, lost: lost.join() };
  };
  const twice = async (what: RawBuilder<unknown>) => (await race(what)).won;

  beforeAll(async () => {
    temp = await createTempDatabase(adminUrl as string);
    await migrate({ connectionString: temp.url, dir: MIGRATIONS_DIR });
    const owner = new pg.Client({ connectionString: temp.url });
    await owner.connect();
    await accountsFor(owner, ANA, BEN, OLA, SAM, YUN);
    const one = async (text: string, values: unknown[] = []) =>
      (await owner.query(text, values)).rows[0].id as string;
    try {
      const market = await one("select id from market where slug = 'chicago'");
      const roastery = (slug: string) =>
        one(
          "insert into roastery (market_id, timezone, slug, name, status, accepts_orders) values ($1,'America/Chicago',$2,$2,'active',true) returning id",
          [market, slug],
        );
      id.x = await roastery("x-roasters");
      id.y = await roastery("y-roasters");
      await owner.query(
        "insert into roastery_member (roastery_id, user_id, role) values ($1,$2,'owner'), ($1,$3,'staff'), ($4,$5,'owner')",
        [id.x, OLA, SAM, id.y, YUN],
      );
      id.roast = await one(
        "insert into roast (roastery_id, roast_on, cutoff_at, pickup_from, max_bags) values ($1,'2027-04-20','2027-04-19 18:00-05','2027-04-21 10:00-05',40) returning id",
        [id.x],
      );
      id.checkout = await one(
        "insert into checkout (user_id, customer_id, status, total_cents) values ($1, (select id from customer where user_id = $1), 'paid', 4000) returning id",
        [ANA],
      );
      const order = (part: number, number: string) =>
        one(
          `insert into orders (checkout_id, roastery_id, part, roast_id, number, fulfillment, subtotal_cents, tax_cents,
                               tax_rate_bps, total_cents, acquisition, order_seq, fee_bps, fee_cents, fee_snapshot, status, placed_at)
           values ($1,$2,$3,$4,$5,'pickup',2100,32,150,2132,'platform','first',2500,500,'{}','placed',now()) returning id`,
          [id.checkout, id.x, part, id.roast, number],
        );
      id.today = await order(1, "EB-1-A");
      id.wednesday = await order(2, "EB-1-B");
      const report = (reason: string) =>
        one(
          "insert into problem_report (order_id, reported_by, reason, wants, amount_cents) values ($1,$2,$3,'refund',2132) returning id",
          [id.today, ANA, reason],
        );
      id.wrong = await report("wrong_coffee");
      id.taste = await report("not_my_taste");
      await owner.query(
        "insert into refund (order_id, amount_cents, undoes_sale, coffee_cents, tax_cents, reason, statement_by, created_by) values ($1,2132,false,2100,32,'taste','2027-04-29','rule')",
        [id.today],
      );
      await owner.query(
        "insert into payout (roastery_id, period_start, period_end, amount_cents) values ($1,'2027-04-05','2027-04-11',28428)",
        [id.x],
      );
      id.thread = await one(
        "insert into support_thread (user_id, about, order_id) values ($1,'EB-1-A',$2) returning id",
        [ANA, id.today],
      );
      await owner.query(
        "insert into support_message (thread_id, author, body) values ($1,'customer','Can I pick it up on Tuesday?')",
        [id.thread],
      );
      await owner.query(
        "insert into roastery_license (roastery_id, kind, number, file_key, valid_until) values ($1,'retail_food','1','secret-file','2029-01-15')",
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

  it("two trips: one payment can hold two orders at the same roastery", async () => {
    const found = await rows(user(ANA), sql`select number from orders order by number`);
    expect(found).toEqual([{ number: "EB-1-A" }, { number: "EB-1-B" }]);
  });

  it("no two open orders of a shop have the same four numbers", async () => {
    const draws = (...codes: string[]) => ({ code: () => codes.shift() ?? "0000" });
    const free = (shopId = "", ...codes: string[]) =>
      withActor(db, user(BEN), (trx) => freeCode(trx, draws(...codes), shopId));
    const [mine] = await rows(
      system,
      sql<{
        id: string;
      }>`insert into orders (checkout_id, roastery_id, part, number, fulfillment, subtotal_cents, total_cents, acquisition,
                             order_seq, fee_bps, fee_cents, fee_snapshot, status, placed_at, pickup_code)
         values (${id.checkout}, ${id.x}, 9, 'EB-1-I', 'pickup', 2100, 2100, 'platform', 'first', 2500, 525, '{}', 'placed', now(), '4071')
         returning id`,
    );
    expect(await free(id.x, "4071", "5520")).toBe("5520");
    // Another shop has a shelf of its own.
    expect(await free(id.y, "4071", "5520")).toBe("4071");
    await rows(system, sql`update orders set status = 'fulfilled' where id = ${mine?.id}`);
    expect(await free(id.x, "4071", "5520")).toBe("4071");
    await rows(system, sql`delete from orders where id = ${mine?.id}`);
  });

  it("the same part twice is refused, so a double click cannot make a third order", async () => {
    await expect(
      rows(
        system,
        sql`insert into orders (checkout_id, roastery_id, part, number, fulfillment, subtotal_cents, total_cents, acquisition, order_seq, fee_bps, fee_cents, fee_snapshot)
            values (${id.checkout}, ${id.x}, 2, 'EB-1-C', 'pickup', 1, 1, 'platform', 'first', 0, 0, '{}')`,
      ),
    ).rejects.toThrow(/orders_checkout_roastery_part_key/);
  });

  it("an order that nobody has paid is a draft: the customer sees it, the shop does not", async () => {
    const checkout = await rows(
      system,
      sql<{
        id: string;
      }>`insert into checkout (user_id, customer_id, status, total_cents)
          select user_id, id, 'open', 1800 from customer where user_id = ${ANA} returning id`,
    );
    const draft = sql`insert into orders (checkout_id, roastery_id, number, fulfillment, subtotal_cents, total_cents, acquisition, order_seq, fee_bps, fee_cents, fee_snapshot)
                      values (${checkout[0]?.id}, ${id.x}, 'EB-2', 'pickup', 1800, 1800, 'platform', 'first', 0, 0, '{}')`;
    await rows(system, draft);
    const seen = sql`select status from orders where number = 'EB-2'`;
    expect(await rows(user(ANA), seen)).toEqual([{ status: "draft" }]);
    expect(await rows(user(SAM), seen)).toEqual([]);
    // The shop can neither make it real nor turn a paid order back into a draft.
    expect(await affected(user(SAM), sql`update orders set status = 'ready' where number = 'EB-2'`)).toBe(0);
    await expect(
      rows(user(SAM), sql`update orders set status = 'draft' where number = 'EB-1-A'`),
    ).rejects.toThrow(/An order cannot go from placed to draft/);
    await expect(
      rows(system, sql`update orders set status = 'placed' where number = 'EB-2'`),
    ).rejects.toThrow(/orders_paid_or_draft/);
    await rows(system, sql`update orders set status = 'placed', placed_at = now() where number = 'EB-2'`);
    expect(await rows(user(SAM), seen)).toEqual([{ status: "placed" }]);
    await rows(system, sql`delete from orders where number = 'EB-2'`);
  });

  it("the parts of a refund add up to what the customer gets", async () => {
    await expect(
      rows(
        system,
        sql`insert into refund (order_id, amount_cents, undoes_sale, coffee_cents, tax_cents, reason, statement_by, created_by)
            values (${id.wednesday}, 2132, true, 2100, 31, 'problem', now(), 'rule')`,
      ),
    ).rejects.toThrow(/refund_adds_up/);
  });

  it("an order whose parts do not add up is refused, and so are points without a worth", async () => {
    const order = (number: string, points: number, worth: number, total: number, rate: number | null = 150) =>
      rows(
        system,
        sql`insert into orders (checkout_id, roastery_id, part, number, fulfillment, subtotal_cents, discount_cents, points_used,
                                points_cents, tax_cents, tax_rate_bps, total_cents, acquisition, order_seq, fee_bps, fee_cents, fee_snapshot)
            values (${id.checkout}, ${id.x}, 3, ${number}, 'pickup', 2200, 300, ${points}, ${worth}, 33, ${rate}, ${total},
                    'platform', 'first', 0, 0, '{}')`,
      );
    await expect(order("EB-3", 0, 0, 1934)).rejects.toThrow(/orders_adds_up/);
    await expect(order("EB-3", 184, 0, 1933)).rejects.toThrow(/orders_points_are_worth_something/);
    // Rates change twice a year, and a refund gives back the one of that day. So the order keeps its rate.
    await expect(order("EB-3", 184, 368, 1565, null)).rejects.toThrow(/orders_tax_has_a_rate/);
    await order("EB-3", 184, 368, 1565);
    await rows(system, sql`delete from orders where number = 'EB-3'`);
  });

  it("nobody gets back more than was paid, however often the button is pressed", async () => {
    const back = (order: string | undefined, coffee: number, tax: number, reason = "problem", shipping = 0) =>
      rows(
        system,
        sql`insert into refund (order_id, amount_cents, undoes_sale, coffee_cents, tax_cents, shipping_cents, reason, statement_by, created_by)
            values (${order}, ${coffee + tax + shipping}, true, ${coffee}, ${tax}, ${shipping}, ${reason}, now(), 'mike')`,
      );
    // EB-1-A was refunded whole when this test began.
    await expect(back(id.today, 100, 0)).rejects.toThrow(/more than what was paid/);
    // One bag after the other is fine, until nothing is left. Postage was never paid on this one.
    await back(id.wednesday, 1000, 15);
    await back(id.wednesday, 1100, 17);
    await expect(back(id.wednesday, 1, 0)).rejects.toThrow(/more than what was paid/);
    await expect(back(id.wednesday, 0, 0, "problem", 550)).rejects.toThrow(/more than what was paid/);
    // One that came back, because the card is closed, counts as well: we owe it another way, and the card must not get it once more.
    const that = sql`order_id = ${id.wednesday} and coffee_cents = 1100`;
    await expect(rows(system, sql`update refund set status = 'failed' where ${that}`)).rejects.toThrow(
      /refund_came_back/,
    );
    await rows(system, sql`update refund set status = 'failed', came_back_at = now() where ${that}`);
    await expect(back(id.wednesday, 1100, 17)).rejects.toThrow(/more than what was paid/);
    // Whoever paid it says how, or it is not paid.
    await expect(rows(system, sql`update refund set other_way_at = now() where ${that}`)).rejects.toThrow(
      /refund_other_way/,
    );
    // "Charged twice" is a refund like any other. A payment has one charge, so there is no second one that could go back.
    await expect(back(id.wednesday, 2100, 32, "charged_twice")).rejects.toThrow(/more than what was paid/);
    await rows(system, sql`delete from refund where order_id = ${id.wednesday}`);
  });

  it("postage paid later is a payment of its own, with its own refund, and only the customer sees it", async () => {
    const pay = (status: string) =>
      rows(
        system,
        sql<{
          id: string;
        }>`insert into postage_payment (order_id, because, ship_to, amount_cents, status, paid_at)
            values (${id.wednesday}, 'ship_instead', '{"street":"1 A St"}', 550, ${status}, ${status === "paid" ? sql`now()` : null})
            returning id`,
      );
    const back = (payment: string | undefined, shipping: number) =>
      rows(
        system,
        sql`insert into refund (order_id, postage_payment_id, amount_cents, undoes_sale, coffee_cents, shipping_cents, reason, statement_by, created_by)
            values (${id.wednesday}, ${payment}, ${shipping}, false, 0, ${shipping}, 'not_arrived', now(), 'rule')`,
      );
    const open = (await pay("open"))[0]?.id;
    const paid = (await pay("paid"))[0]?.id;
    expect(
      await rows(user(ANA), sql`select amount_cents from postage_payment where status = 'paid'`),
    ).toEqual([{ amount_cents: 550 }]);
    expect(await rows(user(SAM), sql`select id from postage_payment`)).toHaveLength(0);
    expect(await rows(user(BEN), sql`select id from postage_payment`)).toHaveLength(0);
    await expect(rows(user(ANA), sql`update postage_payment set status = 'paid'`)).rejects.toThrow(
      /permission denied/,
    );
    await expect(back(open, 550)).rejects.toThrow(/not paid for this order/);
    await back(paid, 550);
    await expect(back(paid, 1)).rejects.toThrow(/more than what was paid/);
    await rows(system, sql`delete from refund where order_id = ${id.wednesday}`);
    await rows(system, sql`delete from postage_payment`);
  });

  it("books that do not balance cannot be written", async () => {
    // Dana's payment of $67.46: two roasteries, one parcel, our $3.00. Page 10.15 shows the same lines.
    const lines: [string, number][] = [
      ["stripe_clearing", 6746],
      ["roastery_payable", -1695],
      ["roastery_payable", -3619],
      ["postage_payable", -550],
      ["sales_tax_for_shops", -96],
      ["stripe_clearing", -226],
      ["commission_revenue", -860],
      ["promo_expense", 300],
    ];
    const write = (list: [string, number][]) =>
      withActor(db, system, async (trx) => {
        const entry = await sql<{
          id: string;
        }>`insert into journal_entry (kind, checkout_id) values ('sale', ${id.checkout}) returning id`.execute(
          trx,
        );
        for (const [code, amount] of list) {
          await sql`insert into posting (journal_entry_id, account_id, amount_cents)
                    select ${entry.rows[0]?.id}, a.id, ${amount} from account a where a.code = ${code} and a.roastery_id is null`.execute(
            trx,
          );
        }
      });
    await write(lines);
    await expect(write(lines.slice(1))).rejects.toThrow(/does not sum to zero/);
    await expect(write([])).rejects.toThrow(/does not sum to zero/);
    expect(
      await rows(system, sql`select sum(amount_cents)::int as sum, count(*)::int as lines from posting`),
    ).toEqual([{ sum: 0, lines: lines.length }]);
  });

  describe("something changed and the customer may choose", () => {
    const ask = (kind: ChoiceKind, silent: string) =>
      rows(
        system,
        sql`insert into order_choice (order_id, kind, options, default_option, answer_by)
            values (${id.wednesday}, ${kind}, '[]', ${silent}, '2027-04-27')`,
      );
    const answered = (chosen: string) =>
      rows(system, sql`update order_choice set chosen = ${chosen}, chosen_at = now() where chosen is null`);
    afterEach(() => rows(system, sql`delete from order_choice`));

    it("one thing at a time", async () => {
      await ask("late", "wait");
      await expect(ask("late", "refund")).rejects.toThrow(/order_choice_open_idx/);
    });

    it("saying nothing is a yes only once, and the rule and the database agree on every pair", async () => {
      const kinds = Object.keys(CHOICES) as ChoiceKind[];
      for (const first of kinds) {
        for (const second of kinds) {
          await ask(first, whenSilent(first));
          await answered(whenSilent(first));
          const now = whenSilent(second, { asked: [first] });
          // What the table says for a first time is refused when it is the second time.
          const usual = whenSilent(second);
          const pair = `${first}, then ${second}`;
          if (now !== usual) {
            await expect(ask(second, usual), pair).rejects.toThrow(/no answer means the money back/);
          }
          await ask(second, now);
          await rows(system, sql`delete from order_choice`);
        }
      }
    });
  });

  it("the database takes exactly the steps of the table, and from a roastery only its own", async () => {
    const statuses = [...new Set(RULES.flatMap((rule) => rule.from).concat("cancelled", "refunded"))];
    expect(statuses).toHaveLength(10);
    const steps = (byRoastery: boolean) =>
      new Set(
        RULES.filter((rule) => rule.to !== "same" && (!byRoastery || rule.by.includes("roastery")))
          .flatMap((rule) => rule.from.map((from) => [from, rule.to] as const))
          .filter(([from, to]) => from !== to)
          .map((step) => step.join(">")),
      );
    const owner = new pg.Client({ connectionString: temp.url });
    await owner.connect();
    const undo = new Error("undo");
    // Tries the step and takes it back. Another rule may still object, but not this one.
    const refused = async (actor: Actor, to: OrderStatus) => {
      try {
        await withActor(db, actor, async (trx) => {
          const done = await sql`update orders set status = ${to} where id = ${id.wednesday}`.execute(trx);
          if (Number(done.numAffectedRows) === 0) throw new Error("An order cannot go: not visible");
          throw undo;
        });
      } catch (error) {
        return /An order cannot go/.test(String(error));
      }
      return false;
    };
    try {
      const before = (await owner.query("select status, placed_at from orders where id = $1", [id.wednesday]))
        .rows[0];
      await owner.query("set session_replication_role = replica"); // no triggers for this login
      const put = (status: string, placedAt: unknown) =>
        owner.query("update orders set status = $2, placed_at = $3 where id = $1", [
          id.wednesday,
          status,
          placedAt,
        ]);
      const found = { us: new Set<string>(), roastery: new Set<string>() };
      for (const from of statuses) {
        await put(from, from === "draft" ? null : "2027-04-15 09:12-05");
        for (const to of statuses) {
          if (from === to) continue;
          if (!(await refused(system, to))) found.us.add(`${from}>${to}`);
          if (!(await refused(user(SAM), to))) found.roastery.add(`${from}>${to}`);
        }
      }
      await put(before.status, before.placed_at);
      expect([...found.us].sort()).toEqual([...steps(false)].sort());
      expect([...found.roastery].sort()).toEqual([...steps(true)].sort());
    } finally {
      await owner.end();
    }
  });

  it("two people in the same second: whoever comes second meets the new status", async () => {
    const step = (from: string, to: string) =>
      withActor(db, system, async (trx) => {
        await sql`select pg_sleep(0.05)`.execute(trx);
        await sql`update orders set status = ${to} where id = ${id.wednesday}`.execute(trx);
        return `${from}>${to}`;
      });
    const status = async () =>
      (await rows(system, sql<{ status: string }>`select status from orders where id = ${id.wednesday}`))[0]
        ?.status;
    const start = await status();
    expect(start).toBe("placed");
    const both = await Promise.allSettled([step("placed", "cancelled"), step("placed", "scheduled")]);
    // Either order is possible. A cancelled order never comes back, and a scheduled one cannot be cancelled.
    expect(both.filter((one) => one.status === "fulfilled")).toHaveLength(1);
    expect(["cancelled", "scheduled"]).toContain(await status());
    const owner = new pg.Client({ connectionString: temp.url });
    await owner.connect();
    await owner.query("set session_replication_role = replica");
    await owner.query("update orders set status = 'placed' where id = $1", [id.wednesday]);
    await owner.end();
  });

  describe("somebody else's service is silent", () => {
    it("a refund that Stripe has not confirmed yet already counts, so nobody can spend it again", async () => {
      const back = (coffee: number, tax: number) =>
        rows(
          system,
          sql<{
            status: string;
          }>`insert into refund (order_id, amount_cents, undoes_sale, coffee_cents, tax_cents, reason, statement_by, created_by)
              values (${id.wednesday}, ${coffee + tax}, true, ${coffee}, ${tax}, 'cancelled', now(), 'rule') returning status`,
        );
      expect(await back(2100, 32)).toEqual([{ status: "waiting" }]);
      await expect(back(1, 0)).rejects.toThrow(/more than what was paid/);
      await rows(system, sql`delete from refund where order_id = ${id.wednesday}`);
    });

    it("a label is asked for once, and a box without one cannot be on its way", async () => {
      const ask = () =>
        rows(
          system,
          sql<{ status: string }>`insert into shipment (order_id, service, postage_cents, postage_paid_by)
              values (${id.wednesday}, 'ground', 550, 'customer') returning status`,
        );
      expect(await ask()).toEqual([{ status: "buying" }]);
      await expect(ask()).rejects.toThrow(/shipment_one_label_idx/);
      const now = (change: RawBuilder<unknown>) =>
        rows(system, sql`update shipment set ${change} where order_id = ${id.wednesday}`);
      await expect(now(sql`status = 'in_transit'`)).rejects.toThrow(/shipment_has_its_label/);
      // The label service knows the box, and nothing is paid yet.
      await now(sql`label_ref = 'shp_1'`);
      await expect(now(sql`status = 'label'`)).rejects.toThrow(/shipment_has_its_label/);
      await now(sql`tracking_number = '9400', status = 'label'`);
      await now(sql`status = 'in_transit'`);
      await rows(system, sql`delete from shipment where order_id = ${id.wednesday}`);
    });
  });

  describe("a new bag for one that went wrong", () => {
    const order = async (over: Record<string, unknown>) => {
      const row = {
        checkout_id: id.checkout,
        roastery_id: id.x,
        part: 3,
        roast_id: id.roast,
        number: "EB-1-C",
        fulfillment: "pickup",
        subtotal_cents: 0,
        total_cents: 0,
        acquisition: "platform",
        order_seq: "first",
        fee_bps: 0,
        fee_cents: 0,
        fee_snapshot: "{}",
        status: "placed",
        placed_at: "2027-04-19 18:22-05",
        replaces_order_id: id.wednesday,
        replaces_report_id: id.wrong,
        new_bag_on: "roastery",
        ...over,
      };
      const columns = sql.join(Object.keys(row).map((name) => sql.ref(name)));
      const [made] = await rows(
        system,
        sql<{
          id: string;
        }>`insert into orders (${columns}) values (${sql.join(Object.values(row))}) returning id`,
      );
      return made?.id;
    };
    const gone = () => rows(system, sql`delete from orders where new_bag_on is not null`);

    it("is an order of its own, so the shop finds it in its roast and the customer follows it", async () => {
      const made = await order({});
      const list = sql`select number, new_bag_on from orders where roast_id = ${id.roast} order by number`;
      const all = [
        { number: "EB-1-A", new_bag_on: null },
        { number: "EB-1-B", new_bag_on: null },
        { number: "EB-1-C", new_bag_on: "roastery" },
      ];
      expect(await rows(user(SAM), list)).toEqual(all);
      expect(await rows(user(ANA), list)).toEqual(all);
      expect(await rows(user(YUN), list)).toEqual([]);
      // It walks through the same steps as any order.
      expect(await affected(user(SAM), sql`update orders set status = 'roasted' where id = ${made}`)).toBe(1);
      await gone();
    });

    it("costs the customer nothing, and money can only come back from the order that was paid", async () => {
      await expect(order({ subtotal_cents: 2100, total_cents: 2100 })).rejects.toThrow(
        /orders_new_bag_is_free/,
      );
      await expect(order({ fee_cents: 210 })).rejects.toThrow(/orders_new_bag_is_free/);
      await expect(order({ new_bag_on: null })).rejects.toThrow(/orders_new_bag_is_free/);
      await expect(order({ replaces_order_id: null })).rejects.toThrow(/orders_new_bag_is_free/);
      const made = await order({});
      await expect(
        rows(
          system,
          sql`insert into refund (order_id, amount_cents, undoes_sale, coffee_cents, tax_cents, reason, statement_by, created_by)
              values (${made}, 2132, true, 2100, 32, 'problem', now(), 'rule')`,
        ),
      ).rejects.toThrow(/more than what was paid/);
      await gone();
    });

    it("belongs to the payment and the roastery of the first bag", async () => {
      await expect(order({ roastery_id: id.y, part: 1, roast_id: null })).rejects.toThrow(
        /orders_replaces_fkey/,
      );
    });

    it("comes once for each report, and again only if it was given up", async () => {
      const made = await order({});
      await expect(order({ part: 4, number: "EB-1-D" })).rejects.toThrow(/orders_new_bag_for_report_idx/);
      await rows(system, sql`update orders set status = 'cancelled' where id = ${made}`);
      await order({ part: 4, number: "EB-1-D" });
      await gone();
    });
  });

  describe("pressed twice in the same second", () => {
    it("the $3.00 is used once for each person, and again after a cancel", async () => {
      const [rule] = await rows(
        system,
        sql<{ id: string }>`select id from promo_rule where code = 'FIRST_AT_ROASTERY_3'`,
      );
      const redeem = (order: string | undefined, card: string) =>
        sql`insert into promo_redemption (promo_rule_id, order_id, roastery_id, user_id, card_fingerprint, amount_cents)
            values (${rule?.id}, ${order}, ${id.x}, ${ANA}, ${card}, 300)`;
      const both = await Promise.allSettled([
        rows(system, redeem(id.today, "card_1")),
        rows(system, redeem(id.wednesday, "card_2")),
      ]);
      expect(both.filter((window) => window.status === "fulfilled")).toHaveLength(1);
      await rows(system, sql`update promo_redemption set given_back_at = now()`);
      await rows(system, sql`delete from promo_redemption where order_id = ${id.wednesday}`);
      await rows(system, redeem(id.wednesday, "card_1"));
      await rows(system, sql`delete from promo_redemption`);
    });

    it("postage is paid in one window at a time, and money that has come in is written down, always", async () => {
      const pay = sql`insert into postage_payment (order_id, because, ship_to, amount_cents)
                      values (${id.wednesday}, 'ship_instead', '{}', 550)`;
      expect(await twice(pay)).toBe(1);
      const paid = sql`update postage_payment set status = 'paid', paid_at = now() where status = 'open'`;
      await rows(system, paid);
      await rows(system, pay);
      await rows(system, paid);
      await rows(system, sql`delete from postage_payment`);
    });

    it("points are spent once, but a refund may take the balance below zero", async () => {
      const book = (delta: number, reason: string) =>
        sql`insert into points_ledger (user_id, delta, reason) values (${BEN}, ${delta}, ${reason})`;
      await rows(system, book(60, "earn"));
      expect(await twice(book(-50, "redeem"))).toBe(1);
      await expect(rows(system, book(-11, "redeem"))).rejects.toThrow(/Not enough points/);
      await rows(system, book(-60, "take_back"));
    });

    it("a roast is stopped once, and a safety stop can still follow", async () => {
      const [coffee] = await rows(
        system,
        sql<{
          id: string;
        }>`insert into product (roastery_id, slug, name) values (${id.x}, 'stopped', 'Stopped') returning id`,
      );
      const stop = (kind: string) =>
        sql`insert into batch_stop (roastery_id, product_id, roasted_on, kind, stopped_by, message)
            values (${id.x}, ${coffee?.id}, '2027-04-08', ${kind}, 'roastery', 'Too dark')`;
      expect(await twice(stop("quality"))).toBe(1);
      await rows(system, stop("safety"));
      await rows(system, sql`delete from batch_stop`);
      await rows(system, sql`delete from product where id = ${coffee?.id}`);
    });
  });

  it("the database knows every choice the rules know, and no other", async () => {
    const [known] = await rows(
      system,
      sql<{
        list: string;
      }>`select pg_get_constraintdef(oid) as list from pg_constraint where conname = 'order_choice_kind_check'`,
    );
    const kinds = [...(known?.list ?? "").matchAll(/'(\w+)'::text/g)].map((m) => m[1]);
    expect(kinds.sort()).toEqual(Object.keys(CHOICES).sort());
  });

  it("a list of a shop's customers never takes over somebody we brought", async () => {
    const add = (email: string, source: string) =>
      rows(
        system,
        sql`insert into customer_roastery_link (roastery_id, customer_id, source)
            values (${id.x}, customer_of(${email}::citext), ${source})
            on conflict do nothing returning source`,
      );
    expect(await add("new.to.us@example.com", "platform")).toHaveLength(1);
    expect(await add("new.to.us@example.com", "roastery_list")).toHaveLength(0);
    expect(await add("a.regular@example.com", "roastery_list")).toEqual([{ source: "roastery_list" }]);
    await rows(
      system,
      sql`delete from customer_roastery_link l using customer k
          where k.id = l.customer_id and k.email in ('new.to.us@example.com', 'a.regular@example.com')`,
    );
  });

  it("the shop's tax account is not for the public, nor for anybody signed in", async () => {
    await rows(system, sql`update roastery set tax_account = '4321-8765' where id = ${id.x}`);
    await expect(rows(visitor, sql`select tax_account from roastery`)).rejects.toThrow(/permission denied/);
    await expect(rows(user(SAM), sql`select tax_account from roastery`)).rejects.toThrow(/permission denied/);
  });

  it("a roastery sees a report about a wrong bag, but never who disliked the taste", async () => {
    expect(await rows(user(SAM), sql`select reason from problem_report`)).toEqual([
      { reason: "wrong_coffee" },
    ]);
    expect(await rows(user(ANA), sql`select id from problem_report`)).toHaveLength(2);
    expect(await rows(user(BEN), sql`select id from problem_report`)).toHaveLength(0);
    expect(await rows(user(YUN), sql`select id from problem_report`)).toHaveLength(0);
  });

  it("a customer cannot approve a refund for themselves", async () => {
    await expect(
      rows(user(ANA), sql`update problem_report set status = 'approved', decided_at = now()`),
    ).rejects.toThrow(/permission denied/);
    await expect(
      rows(
        user(ANA),
        sql`insert into refund (order_id, amount_cents, undoes_sale, coffee_cents, reason, statement_by, created_by) values (${id.today}, 1, false, 1, 'goodwill', now(), 'me')`,
      ),
    ).rejects.toThrow(/permission denied/);
  });

  it("refunds are seen by the customer, not by the roastery", async () => {
    expect(await rows(user(ANA), sql`select amount_cents from refund`)).toHaveLength(1);
    expect(await rows(user(OLA), sql`select amount_cents from refund`)).toHaveLength(0);
  });

  it("staff never see money, the owner sees only their own", async () => {
    expect(await rows(user(SAM), sql`select id from payout`)).toHaveLength(0);
    expect(await rows(user(OLA), sql`select id from payout`)).toHaveLength(1);
    expect(await rows(user(YUN), sql`select id from payout`)).toHaveLength(0);
  });

  it("the license file itself is never readable, even by the owner", async () => {
    expect(await rows(user(OLA), sql`select status from roastery_license`)).toHaveLength(1);
    // The receipt of a renewal has to say which license it renews.
    await expect(
      rows(
        system,
        sql`insert into roastery_license (roastery_id, kind, number, file_key) values (${id.x}, 'renewal_receipt', '1', 'r')`,
      ),
    ).rejects.toThrow(/roastery_license_receipt_names_the_end/);
    await expect(rows(user(OLA), sql`select file_key from roastery_license`)).rejects.toThrow(
      /permission denied/,
    );
  });

  it("visitors see roast days, but not who roasted or how many bags fit", async () => {
    expect(await rows(visitor, sql`select roast_on from roast`)).toHaveLength(1);
    await expect(rows(visitor, sql`select max_bags from roast`)).rejects.toThrow(/permission denied/);
    await expect(rows(visitor, sql`select roasted_by from roast`)).rejects.toThrow(/permission denied/);
  });

  it("a roastery cannot move a roast behind the customers' backs", async () => {
    await expect(rows(user(OLA), sql`update roast set roast_on = '2027-04-22'`)).rejects.toThrow(
      /permission denied/,
    );
  });

  it("a conversation is private to the person who wrote", async () => {
    expect(await rows(user(ANA), sql`select body from support_message`)).toHaveLength(1);
    expect(await rows(user(BEN), sql`select body from support_message`)).toHaveLength(0);
    expect(await rows(user(OLA), sql`select body from support_message`)).toHaveLength(0);
  });

  it("anyone may ask to be told, nobody can read the list", async () => {
    await rows(
      visitor,
      sql`insert into waitlist (kind, query, email) values ('area_opens', 'Milwaukee', 'a@example.com')`,
    );
    await expect(rows(visitor, sql`select email from waitlist`)).rejects.toThrow(/permission denied/);
  });

  it("an email typed at the counter is a follow without an account, once, and nobody can read it", async () => {
    const follow = (shop: string | undefined) =>
      rows(
        system,
        sql`insert into email_follow (roastery_id, customer_id) values (${shop}, customer_of('lee@example.com'))`,
      );
    await follow(id.x);
    await expect(follow(id.x)).rejects.toThrow(/email_follow_pkey/);
    await follow(id.y);
    await expect(rows(user(OLA), sql`select customer_id from email_follow`)).rejects.toThrow(
      /permission denied/,
    );
  });

  it("followers hear from a shop twice in 30 days at most, and only the server writes it down", async () => {
    const tell = (who: Actor, body = "First roast is Tuesday.") =>
      rows(
        who,
        sql`insert into announcement (roastery_id, about, body, written_by, sent_at, goes_out_on)
            values (${id.x}, 'just_roasted', ${body}, ${OLA}, now(), current_date + 1)`,
      );
    // It looks for web addresses and asks who follows, so a page of the shop never writes the row itself.
    await expect(tell(user(OLA))).rejects.toThrow(/permission denied/);
    await tell(system);
    await tell(system);
    await expect(tell(system)).rejects.toThrow(/two announcements/);
    await rows(system, sql`update announcement set sent_at = now() - interval '31 days'`);
    await tell(system);
    await expect(rows(user(OLA), sql`update announcement set body = 'x'`)).rejects.toThrow(
      /permission denied/,
    );
    expect(await rows(user(OLA), sql`select body from announcement`)).toHaveLength(3);
    expect(await rows(user(SAM), sql`select body from announcement`)).toHaveLength(0);
  });

  it("“stop these emails” works for everybody, once is enough, and nobody can read who stopped", async () => {
    const stop = (topic: string, shop: string | null = null) =>
      rows(
        system,
        sql`insert into email_off (email_hash, topic, roastery_id) values ('a1b2', ${topic}, ${shop})`,
      );
    await stop("listing_report");
    await expect(stop("listing_report")).rejects.toThrow(/email_off_once_idx/);
    await stop("from_roaster", id.x);
    await stop("from_roaster", id.y);
    await expect(stop("from_roaster")).rejects.toThrow(/email_off_check/);
    for (const who of [visitor, user(OLA)]) {
      await expect(rows(who, sql`select topic from email_off`)).rejects.toThrow(/permission denied/);
    }
  });

  it("addresses, the shelf at home, and what we told somebody belong to one person", async () => {
    await rows(
      user(ANA),
      sql`insert into saved_address (user_id, recipient, street, city, region, postal_code) values (${ANA}, 'Ana', '1 A St', 'Chicago', 'IL', '60647')`,
    );
    const bag = (whose: string, state: string, frozenOn: string | null) =>
      sql`insert into shelf_bag (user_id, coffee_name, roaster_name, roasted_on, grams, cups_left, counted_on, state, frozen_on)
          values (${whose}, 'Guji', 'X', '2027-04-20', 340, 18, '2027-04-21', ${state}, ${frozenOn})`;
    await rows(user(ANA), bag(ANA, "open", null));
    // Since when it is in the freezer has to be known, or its age would be wrong.
    await expect(rows(user(ANA), bag(ANA, "frozen", null))).rejects.toThrow(/frozen_since/);
    expect(await rows(user(BEN), sql`select id from saved_address`)).toHaveLength(0);
    expect(await rows(user(BEN), sql`select id from shelf_bag`)).toHaveLength(0);
    await expect(rows(user(BEN), bag(ANA, "open", null))).rejects.toThrow(/row-level security/);

    const notice = sql`insert into notice (user_id, key, kind, title, body, opens, created_at)
                       values (${ANA}, 'ready:1', 'ready', 'Ready to pick up', '', '/orders/EB-1', now())`;
    await rows(system, notice);
    await expect(rows(system, notice)).rejects.toThrow(/notice_user_id_key_key/);
    expect(await rows(user(ANA), sql`select id from notice`)).toHaveLength(1);
    expect(await rows(user(BEN), sql`select id from notice`)).toHaveLength(0);
    // Only we write one, and no page learns the address of a phone.
    await expect(rows(user(ANA), notice)).rejects.toThrow(/permission denied/);
    await expect(rows(user(ANA), sql`select push_token from device`)).rejects.toThrow(/permission denied/);
  });

  it("a gift may wait until the friend says where it goes; any other box needs its address", async () => {
    const paid = await rows(
      system,
      sql<{
        id: string;
      }>`insert into checkout (user_id, customer_id, status, total_cents)
          select user_id, id, 'paid', 2750 from customer where user_id = ${ANA} returning id`,
    );
    const box = (number: string, part: number, waits: boolean) =>
      rows(
        system,
        sql<{
          id: string;
        }>`insert into orders (checkout_id, roastery_id, part, number, fulfillment, subtotal_cents, shipping_cents, total_cents,
                                                acquisition, order_seq, fee_bps, fee_cents, fee_snapshot, status, placed_at, waits_for_address)
                            values (${paid[0]?.id}, ${id.x}, ${part}, ${number}, 'shipping', 2200, 550, 2750,
                                    'platform', 'repeat', 1000, 220, '{}', 'placed', now(), ${waits}) returning id`,
      );
    await expect(box("EB-9-A", 1, false)).rejects.toThrow(/ship_to_known/);
    const gift = await box("EB-9-A", 1, true);
    const card = (more: string, values: RawBuilder<unknown>) =>
      rows(
        system,
        sql`insert into gift (order_id, from_name, to_name ${sql.raw(more)}) values (${gift[0]?.id}, 'Dana', 'Min' ${values})`,
      );
    const soon = sql`now() + interval '14 days'`;
    // Whoever is asked has an email, and a day on which we stop waiting.
    await expect(card(", asked_at, asks", sql`, now(), 1`)).rejects.toThrow(/asked_is_whole/);
    await expect(card(", asked_at, asks, give_up_at", sql`, now(), 1, ${soon}`)).rejects.toThrow(
      /asked_is_whole/,
    );
    await expect(card(", answered_at", sql`, now()`)).rejects.toThrow(/an_answer_is_somebodys/);
    await card(", to_email, asked_at, asks, give_up_at", sql`, 'min@example.com', now(), 1, ${soon}`);
    const answer = sql`update orders set waits_for_address = false where id = ${gift[0]?.id}`;
    await expect(rows(system, answer)).rejects.toThrow(/ship_to_known/);
    await rows(
      system,
      sql`update orders set ship_to = '{"zip":"60613"}', waits_for_address = false where id = ${gift[0]?.id}`,
    );
    expect(await rows(user(ANA), sql`select 1 from gift`).catch((error: Error) => error.message)).toMatch(
      /permission denied/,
    );
  });

  it("the mail carrier is asked once a day, and only the shop's team sees it", async () => {
    const ask = () =>
      rows(
        system,
        sql`insert into carrier_pickup (roastery_id, on_date, boxes, asked_by) values (${id.x}, '2027-04-16', 3, ${SAM})`,
      );
    await ask();
    await expect(ask()).rejects.toThrow(/carrier_pickup_day_idx/);
    expect(await rows(user(SAM), sql`select boxes from carrier_pickup`)).toEqual([{ boxes: 3 }]);
    expect(await rows(user(YUN), sql`select boxes from carrier_pickup`)).toHaveLength(0);
    await expect(rows(user(SAM), sql`update carrier_pickup set boxes = 4`)).rejects.toThrow(
      /permission denied/,
    );
    // Cancelled, so it may be asked again.
    await rows(system, sql`update carrier_pickup set cancelled_at = now()`);
    await ask();
  });

  it("whoever wants to be deleted can change their mind, and afterwards nobody knows who it was", async () => {
    const mine = sql`select because from account_deletion`;
    const leave = (as: string, who: string) =>
      rows(
        user(as),
        sql`insert into account_deletion (user_id, because) values (${who}, 'too_many_messages')`,
      );
    await expect(leave(BEN, ANA)).rejects.toThrow(/row-level security/);
    await leave(ANA, ANA);
    expect(await rows(user(ANA), mine)).toEqual([{ because: "too_many_messages" }]);
    expect(await rows(user(BEN), mine)).toHaveLength(0);
    expect(await affected(user(ANA), sql`delete from account_deletion`)).toBe(1);

    await leave(ANA, ANA);
    await expect(rows(system, sql`update account_deletion set done_at = now()`)).rejects.toThrow(
      /account_deletion_check/,
    );
    await rows(system, sql`update account_deletion set done_at = now(), user_id = null`);
    expect(await rows(user(ANA), mine)).toHaveLength(0);
    expect(await rows(system, mine)).toEqual([{ because: "too_many_messages" }]);
  });

  it("the change log and conversations cannot be rewritten, even by our own code", async () => {
    await rows(
      system,
      sql`insert into audit_log (actor, action, target_kind, target_id) values ('mike', 'refund', 'order', 'EB-1-A')`,
    );
    await expect(rows(system, sql`update audit_log set actor = 'someone'`)).rejects.toThrow(
      /permission denied/,
    );
    await expect(rows(system, sql`delete from support_message`)).rejects.toThrow(/permission denied/);
  });

  it("the same message is never sent twice", async () => {
    const send = () =>
      rows(
        system,
        sql`insert into message_sent (dedupe_key, template, channel, recipient) values ('ready:EB-1-A:email', 'ready', 'email', 'a@example.com')`,
      );
    await send();
    await expect(send()).rejects.toThrow(/message_sent_once/);
  });

  describe("everything that may happen only once", () => {
    beforeAll(async () => {
      const one = async (what: RawBuilder<{ id: string }>) => (await rows(system, what))[0]?.id as string;
      id.coffee = await one(
        sql`insert into product (roastery_id, slug, name) values (${id.x}, 'guji', 'Guji') returning id`,
      );
      id.lastBag = await one(
        sql`insert into product_variant (product_id, size_label, grams, price_cents, ready_quantity, ready_roasted_on)
            values (${id.coffee}, '12 oz', 340, 2200, 1, '2027-04-13') returning id`,
      );
      const checkout = await one(
        sql`insert into checkout (user_id, customer_id, status, total_cents)
          select user_id, id, 'paid', 6396 from customer where user_id = ${BEN} returning id`,
      );
      const order = (part: number, number: string, coffee: number, tax: number) =>
        one(sql`insert into orders (checkout_id, roastery_id, part, number, fulfillment, subtotal_cents, tax_cents, tax_rate_bps, total_cents,
                                    acquisition, order_seq, fee_bps, fee_cents, fee_snapshot, status, placed_at)
                values (${checkout}, ${id.x}, ${part}, ${number}, 'pickup', ${coffee}, ${tax}, 150, ${coffee + tax},
                        'platform', 'first', 0, 0, '{}', 'placed', now()) returning id`);
      id.oneBag = await order(1, "EB-3-A", 2100, 32);
      id.twoBags = await order(2, "EB-3-B", 4200, 64);
      id.report = await one(
        sql`insert into problem_report (order_id, reason, wants, amount_cents) values (${id.twoBags}, 'wrong_grind', 'refund', 2132) returning id`,
      );
      id.free = await one(
        sql`insert into listing (market_id, slug, name, region)
            select id, 'nobodys', 'Nobody has it yet', 'IL' from market where slug = 'chicago' returning id`,
      );
    });

    // docs/ARCHITECTURE.md has the same list, in the words of whoever builds it.
    it.each<[string, RegExp, () => RawBuilder<unknown>, ((() => RawBuilder<unknown>) | null)?, Actor?]>([
      [
        "the same request",
        /idempotency_key_pkey/,
        () => sql`insert into idempotency_key (key, actor, request_hash) values ('k1', ${ANA}, 'h')`,
      ],
      [
        "what Stripe tells us twice",
        /idempotency_key_pkey/,
        () =>
          sql`insert into idempotency_key (key, actor, request_hash) values ('stripe:evt_1', 'stripe', 'paid')`,
      ],
      [
        "all the money of an order",
        /more than what was paid/,
        () => sql`insert into refund (order_id, amount_cents, undoes_sale, coffee_cents, tax_cents, reason, statement_by, created_by)
                  values (${id.oneBag}, 2132, true, 2100, 32, 'cancelled', now(), 'rule')`,
      ],
      [
        "money for one of two bags, decided by a rule and by one of us",
        /refund_once_for_a_report_idx/,
        () => sql`insert into refund (order_id, problem_report_id, amount_cents, undoes_sale, coffee_cents, tax_cents, reason, statement_by, created_by)
                  values (${id.twoBags}, ${id.report}, 2132, true, 2100, 32, 'problem', now(), 'rule')`,
      ],
      [
        "a new bag for a report",
        /orders_new_bag_for_report_idx|orders_checkout_roastery_part_key|orders_number_key/,
        () => sql`insert into orders (checkout_id, roastery_id, part, number, fulfillment, subtotal_cents, total_cents, acquisition,
                                      order_seq, fee_bps, fee_cents, fee_snapshot, status, placed_at, replaces_order_id, replaces_report_id, new_bag_on)
                  values (${id.checkout}, ${id.x}, 3, 'EB-1-C', 'pickup', 0, 0, 'platform', 'first', 0, 0, '{}', 'placed', now(),
                          ${id.wednesday}, ${id.wrong}, 'roastery')`,
      ],
      [
        "the roastery's money for an order",
        /order_transfer_pkey/,
        () => sql`insert into order_transfer (order_id, roastery_id, amount_cents, card_fee_cents)
                  values (${id.wednesday}, ${id.x}, 1600, 0)`,
      ],
      [
        "the payout of a week",
        /payout_once/,
        () => sql`insert into payout (roastery_id, period_start, period_end, amount_cents)
                  values (${id.x}, '2027-04-12', '2027-04-18', 19840)`,
      ],
      [
        "the last bag on the shelf, for two customers",
        /ready_quantity_check/,
        () => sql`update product_variant set ready_quantity = ready_quantity - 1 where id = ${id.lastBag}`,
      ],
      [
        "a page that two owners claim",
        /belongs to a roastery already/,
        () => sql`update listing set roastery_id = ${id.x} where id = ${id.free}`,
        () => sql`update listing set roastery_id = ${id.y} where id = ${id.free}`,
      ],
      [
        "a label",
        /shipment_one_label_idx/,
        () => sql`insert into shipment (order_id, service, label_ref, postage_cents, postage_paid_by)
                  values (${id.wednesday}, 'ground', gen_random_uuid()::text, 550, 'customer')`,
      ],
      [
        "the points of an order",
        /points_once_for_an_order_idx/,
        () =>
          sql`insert into points_ledger (user_id, delta, reason, order_id) values (${ANA}, 21, 'earn', ${id.wednesday})`,
      ],
      [
        "a regular order",
        /subscription_once_idx/,
        () => sql`insert into subscription (user_id, roastery_id, product_variant_id, quantity, every_weeks, fulfillment, name,
                    payment_method_ref, card_brand, card_last4, anchor_on, unit_cents, agreed_terms)
                  values (${ANA}, ${id.x}, ${id.lastBag}, 1, 2, 'pickup', 'Ana', 'pm_1', 'visa', '6411', '2027-04-23', 1950, '{}')`,
      ],
      [
        "a report",
        /problem_report_open_once_idx/,
        () => sql`insert into problem_report (order_id, reported_by, reason, wants, amount_cents)
                  values (${id.wednesday}, ${ANA}, 'torn_bag', 'new_bag', 2132)`,
      ],
      [
        "a batch on the scale",
        /roast_batch_typed_idx/,
        () => sql`insert into roast_batch (roastery_id, product_id, roast_id, batch_number, roasted_at, green_lb, roasted_lb, weighed_by)
                  values (${id.x}, ${id.coffee}, ${id.roast}, 2, now(), 14.2, 12.37, ${SAM})`,
        null,
        user(SAM),
      ],
      [
        "“tell me when it is back”",
        /waitlist_open_idx/,
        () =>
          sql`insert into waitlist (kind, product_id, email) values ('product_back', ${id.coffee}, 'a@example.com')`,
        null,
        visitor,
      ],
      [
        "a new commission from the same moment",
        /roastery_fee_assignment_roastery_idx/,
        () => sql`insert into roastery_fee_assignment (roastery_id, fee_plan_id, starts_at)
                  select ${id.x}, id, '2027-05-01' from fee_plan where code = 'standard'`,
      ],
      [
        "a message",
        /message_sent_once/,
        () => sql`insert into message_sent (dedupe_key, template, channel, recipient)
                  values ('roasted:EB-1-A:email', 'roasted', 'email', 'a@example.com')`,
      ],
    ])("%s", async (_what, rule, first, second, who) => {
      const { won, lost } = await race(first(), second?.() ?? first(), who);
      expect(lost).toMatch(rule);
      expect(won).toBe(1);
    });
  });
});
