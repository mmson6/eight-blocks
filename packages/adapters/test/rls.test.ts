import { createTempDatabase, ensureApiLogin, MIGRATIONS_DIR, type TempDatabase } from "@eightblocks/testing";
import { type RawBuilder, sql } from "kysely";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { type Actor, createDatabase, type Database, migrate, withActor } from "../src";
import { accountsFor } from "./accounts";

// Row-level security, proven against a real PostgreSQL, connected the way the API connects
// in production: as a login that owns nothing and may only act as eb_app or eb_system.
// Needs DATABASE_URL (a role allowed to create databases and roles); CI provides it.
const adminUrl = process.env.DATABASE_URL;

const ANA = "user_ana"; // customer
const BEN = "user_ben"; // customer
const OLA = "user_ola"; // owner of roastery X
const SAM = "user_sam"; // staff at roastery X
const YUN = "user_yun"; // owner of roastery Y

const visitor: Actor = { kind: "visitor" };
const system: Actor = { kind: "system" };
const user = (userId: string): Actor => ({ kind: "user", userId });

describe.skipIf(!adminUrl)("row-level security", () => {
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

    // Fixtures are written by the table owner, the way migrations and seeds are.
    const owner = new pg.Client({ connectionString: temp.url });
    await owner.connect();
    await accountsFor(owner, ANA, BEN, OLA, SAM, YUN, "user_gus", "friend", "new_hire", "user_moves");
    const one = async (text: string, values: unknown[] = []) =>
      (await owner.query(text, values)).rows[0].id as string;
    try {
      const market = await one("select id from market where slug = 'chicago'");
      const roastery = (slug: string, status: string) =>
        one(
          "insert into roastery (market_id, timezone, slug, name, status, stripe_account_id) values ($1, 'America/Chicago', $2, $2, $3, $4) returning id",
          [market, slug, status, `acct_${slug}`],
        );
      id.x = await roastery("x-roasters", "active");
      id.y = await roastery("y-roasters", "active");
      id.z = await roastery("z-not-open-yet", "onboarding");

      await owner.query(
        "insert into roastery_member (roastery_id, user_id, role) values ($1,$2,'owner'), ($1,$3,'staff'), ($4,$5,'owner')",
        [id.x, OLA, SAM, id.y, YUN],
      );

      const product = (roasteryId: string | undefined, slug: string, status: string) =>
        one(
          "insert into product (roastery_id, slug, name, status, flavor_family) values ($1,$2,$2,$3,'fruity_bright') returning id",
          [roasteryId, slug, status],
        );
      id.xPublished = await product(id.x, "x-ethiopia", "published");
      id.xDraft = await product(id.x, "x-secret-draft", "draft");
      id.yPublished = await product(id.y, "y-colombia", "published");
      id.zPublished = await product(id.z, "z-early", "published");
      const variant = (productId: string | undefined) =>
        one(
          "insert into product_variant (product_id, size_label, price_cents) values ($1,'12 oz',2200) returning id",
          [productId],
        );
      id.xVariant = await variant(id.xPublished);
      id.xDraftVariant = await variant(id.xDraft);
      id.yVariant = await variant(id.yPublished);

      const listing = (slug: string, status: string) =>
        one(
          "insert into listing (market_id, slug, name, status, region, contact_email, source_note, removed_at) values ($1,$2,$2,$3,'IL','owner@example.com','internal note', case when $3 = 'removed' then now() end) returning id",
          [market, slug, status],
        );
      id.listing = await listing("some-roaster", "public_info");
      id.removedListing = await listing("asked-to-be-removed", "removed");
      id.draftListing = await listing("not-compared-yet", "draft");

      const checkout = (userId: string | null, email: string | null) =>
        one(
          `insert into checkout (user_id, customer_id, status, total_cents, card_fingerprint)
           values ($1, coalesce((select id from customer where user_id = $1), customer_of($2::citext)), 'paid', 2200, 'fp_secret') returning id`,
          [userId, email],
        );
      id.anaCheckout = await checkout(ANA, null);
      id.benCheckout = await checkout(BEN, null);
      id.guestCheckout = await checkout(null, "guest@example.com");

      let n = 0;
      const order = async (
        checkoutId: string | undefined,
        roasteryId: string | undefined,
        variantId: string | undefined,
      ) => {
        const orderId = await one(
          `insert into orders (checkout_id, roastery_id, number, fulfillment, subtotal_cents, total_cents,
                               acquisition, order_seq, fee_bps, fee_cents, fee_snapshot, status, placed_at)
           values ($1,$2,$3,'pickup',2200,2200,'platform','first',2500,550,'{}','placed',now()) returning id`,
          [checkoutId, roasteryId, `T-${++n}`],
        );
        await owner.query(
          "insert into order_item (order_id, product_variant_id, name_snapshot, unit_price_cents, quantity) values ($1,$2,'Bag',2200,1)",
          [orderId, variantId],
        );
        return orderId;
      };
      id.anaAtX = await order(id.anaCheckout, id.x, id.xVariant);
      id.anaAtY = await order(id.anaCheckout, id.y, id.yVariant);
      id.benAtX = await order(id.benCheckout, id.x, id.xVariant);
      id.guestAtY = await order(id.guestCheckout, id.y, id.yVariant);

      await owner.query(
        "insert into points_ledger (user_id, delta, reason) values ($1, 22, 'earn'), ($2, 40, 'earn')",
        [ANA, BEN],
      );
    } finally {
      await owner.end();
    }

    db = createDatabase(await ensureApiLogin(adminUrl as string, temp.url));
  });

  afterAll(async () => {
    await db?.destroy();
    await temp?.drop();
  });

  describe("the safety net", () => {
    it("has row-level security switched on for every table", async () => {
      const off = await rows(
        system,
        sql<{ relname: string }>`
          select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
          where n.nspname = 'public' and c.relkind = 'r' and c.relname <> 'schema_migration'
            and not c.relrowsecurity`,
      );
      expect(off.map((r) => r.relname)).toEqual([]);
    });

    it("refuses any query made without choosing an actor first", async () => {
      await expect(sql`select id from orders`.execute(db)).rejects.toThrow(/permission denied/);
      await expect(sql`select id from product`.execute(db)).rejects.toThrow(/permission denied/);
    });

    it("forgets the actor when the transaction ends, so the next request starts with nothing", async () => {
      expect(await rows(user(ANA), sql`select id from checkout`)).toHaveLength(1);
      await expect(sql`select id from checkout`.execute(db)).rejects.toThrow(/permission denied/);
    });
  });

  describe("a visitor", () => {
    it("sees published coffees of open roasteries, and nothing else from the catalog", async () => {
      const seen = await rows(visitor, sql<{ slug: string }>`select slug from product order by slug`);
      // Not the draft, and not the roastery that is still onboarding.
      expect(seen.map((r) => r.slug)).toEqual(["x-ethiopia", "y-colombia"]);

      const variants = await rows(visitor, sql<{ id: string }>`select id from product_variant`);
      expect(variants.map((r) => r.id).sort()).toEqual([id.xVariant, id.yVariant].sort());
    });

    it("sees listings except the ones a roastery asked us to remove", async () => {
      const seen = await rows(visitor, sql<{ slug: string }>`select slug from listing`);
      expect(seen.map((r) => r.slug)).toEqual(["some-roaster"]);
    });

    it("reads what a box costs and how long it takes, before typing an address", async () => {
      const [shop] = await rows(
        system,
        sql<{ id: string }>`select id from roastery where slug = 'x-roasters'`,
      );
      const estimate = (min: number, max: number) =>
        rows(
          system,
          sql`insert into shipping_estimate (roastery_id, up_to_grams, price_cents, days_min, days_max, looked_up_on)
              values (${shop?.id}, 500, 550, ${min}, ${max}, '2027-04-11')`,
        );
      await expect(estimate(3, 2)).rejects.toThrow(/shipping_estimate_check/);
      await estimate(1, 2);
      const seen = sql`select price_cents, days_min, days_max from shipping_estimate where roastery_id = ${shop?.id}`;
      expect(await rows(visitor, seen)).toEqual([{ price_cents: 550, days_min: 1, days_max: 2 }]);
      await expect(rows(visitor, sql`update shipping_estimate set price_cents = 1`)).rejects.toThrow(
        /permission denied/,
      );
    });

    it("finds a place by its ZIP code or its name, and cannot change one", async () => {
      await rows(
        system,
        sql`insert into postal_area (postal_code, city, region, lat, lng) values ('60647', 'Chicago', 'IL', 41.921, -87.702),
                                                                                 ('53202', 'Milwaukee', 'WI', 43.045, -87.899)`,
      );
      expect(await rows(visitor, sql`select city from postal_area where postal_code = '60647'`)).toEqual([
        { city: "Chicago" },
      ]);
      expect(
        await rows(visitor, sql`select postal_code from postal_area where lower(city) = 'milwaukee'`),
      ).toEqual([{ postal_code: "53202" }]);
      await expect(rows(visitor, sql`delete from postal_area`)).rejects.toThrow(/permission denied/);
      await expect(
        rows(
          system,
          sql`insert into postal_area (postal_code, city, region, lat, lng) values ('60647', 'Twice', 'IL', 41, -87)`,
        ),
      ).rejects.toThrow(/postal_area_pkey/);
    });

    it("cannot read internal columns at all", async () => {
      await expect(rows(visitor, sql`select contact_email from listing`)).rejects.toThrow(
        /permission denied/,
      );
      await expect(rows(visitor, sql`select stripe_account_id from roastery`)).rejects.toThrow(
        /permission denied/,
      );
    });

    it("sees no orders, checkouts, or points", async () => {
      expect(await rows(visitor, sql`select id from checkout`)).toEqual([]);
      expect(await rows(visitor, sql`select id from orders`)).toEqual([]);
      expect(await rows(visitor, sql`select id from order_item`)).toEqual([]);
      expect(await rows(visitor, sql`select id from points_ledger`)).toEqual([]);
    });

    it("cannot read fee plans, the ledger, or redemption records", async () => {
      for (const table of [
        "fee_plan",
        "fee_rule",
        "roastery_fee_assignment",
        "posting",
        "promo_redemption",
        "order_access_token",
        "listing_event",
      ]) {
        await expect(rows(visitor, sql`select * from ${sql.table(table)}`), table).rejects.toThrow(
          /permission denied/,
        );
      }
    });

    it("can ask to be told when a listed roaster joins, but cannot read who else asked", async () => {
      await rows(
        visitor,
        sql`insert into waitlist (kind, listing_id, email) values ('listing_opens', ${id.listing}, 'me@example.com')`,
      );
      await expect(rows(visitor, sql`select email from waitlist`)).rejects.toThrow(/permission denied/);
      // And not for a listing that has been removed.
      await expect(
        rows(
          visitor,
          sql`insert into waitlist (kind, listing_id, email) values ('listing_opens', ${id.removedListing}, 'me@example.com')`,
        ),
      ).rejects.toThrow(/row-level security/);
    });

    it("cannot change the catalog", async () => {
      expect(await affected(visitor, sql`update product set name = 'hacked'`)).toBe(0);
      await expect(
        rows(visitor, sql`insert into product (roastery_id, slug, name) values (${id.x}, 'fake', 'fake')`),
      ).rejects.toThrow(/row-level security/);
    });
  });

  describe("a customer", () => {
    it("sees their own checkout and orders, across roasteries", async () => {
      expect((await rows(user(ANA), sql<{ id: string }>`select id from checkout`)).map((r) => r.id)).toEqual([
        id.anaCheckout,
      ]);
      const orders = await rows(user(ANA), sql<{ id: string }>`select id from orders`);
      expect(orders.map((r) => r.id).sort()).toEqual([id.anaAtX, id.anaAtY].sort());
      expect(await rows(user(ANA), sql`select id from order_item`)).toHaveLength(2);
    });

    it("cannot see another customer's order, even by asking for its id", async () => {
      expect(await rows(user(ANA), sql`select id from orders where id = ${id.benAtX}`)).toEqual([]);
      expect(await rows(user(ANA), sql`select id from checkout where id = ${id.benCheckout}`)).toEqual([]);
    });

    it("sees only their own points", async () => {
      const mine = await rows(user(ANA), sql<{ delta: number }>`select delta from points_ledger`);
      expect(mine.map((r) => r.delta)).toEqual([22]);
    });

    it("cannot read the card fingerprint, change an order, or write points", async () => {
      await expect(rows(user(ANA), sql`select card_fingerprint from checkout`)).rejects.toThrow(
        /permission denied/,
      );
      expect(
        await affected(user(ANA), sql`update orders set status = 'fulfilled' where id = ${id.anaAtX}`),
      ).toBe(0);
      await expect(
        rows(
          user(ANA),
          sql`insert into points_ledger (user_id, delta, reason) values (${ANA}, 9999, 'adjust')`,
        ),
      ).rejects.toThrow(/permission denied/);
    });

    it("can keep a profile for themselves, but not for someone else", async () => {
      await rows(user(ANA), sql`insert into customer_profile (user_id, display_name) values (${ANA}, 'Ana')`);
      await expect(
        rows(user(ANA), sql`insert into customer_profile (user_id, display_name) values (${BEN}, 'Not Ben')`),
      ).rejects.toThrow(/row-level security/);
    });
  });

  describe("a guest with a receipt link", () => {
    it("sees that one checkout and its orders, and no one else's", async () => {
      const guest: Actor = { kind: "guest", checkoutId: id.guestCheckout as string };
      expect((await rows(guest, sql<{ id: string }>`select id from checkout`)).map((r) => r.id)).toEqual([
        id.guestCheckout,
      ]);
      expect((await rows(guest, sql<{ id: string }>`select id from orders`)).map((r) => r.id)).toEqual([
        id.guestAtY,
      ]);
    });

    it("is rejected before any query if the checkout id is not a real id", () => {
      expect(() => withActor(db, { kind: "guest", checkoutId: "' or 1=1 --" }, async () => null)).toThrow(
        /checkout id/,
      );
    });
  });

  describe("a roastery team member", () => {
    it("sees every order placed at their roastery, and none placed elsewhere", async () => {
      const seen = await rows(user(SAM), sql<{ id: string }>`select id from orders`);
      expect(seen.map((r) => r.id).sort()).toEqual([id.anaAtX, id.benAtX].sort());
    });

    it("sees their own drafts but not another roastery's", async () => {
      const seen = await rows(user(SAM), sql<{ slug: string }>`select slug from product order by slug`);
      expect(seen.map((r) => r.slug)).toEqual(["x-ethiopia", "x-secret-draft", "y-colombia"]);
    });

    it("an owner can edit their own coffees, but not another roastery's", async () => {
      expect(
        await affected(user(OLA), sql`update product set name = 'Renamed' where id = ${id.xDraft}`),
      ).toBe(1);
      expect(
        await affected(user(OLA), sql`update product set name = 'Hijacked' where id = ${id.yPublished}`),
      ).toBe(0);
      await expect(
        rows(
          user(OLA),
          sql`insert into product (roastery_id, slug, name) values (${id.y}, 'planted', 'planted')`,
        ),
      ).rejects.toThrow(/row-level security/);
      // Moving one of their own products to another roastery is also refused.
      await expect(
        rows(user(OLA), sql`update product set roastery_id = ${id.y} where id = ${id.xDraft}`),
      ).rejects.toThrow(/row-level security/);
    });

    it("can move their own orders along, but cannot touch money columns or other roasteries' orders", async () => {
      expect(
        await affected(user(SAM), sql`update orders set status = 'roasted' where id = ${id.anaAtX}`),
      ).toBe(1);
      expect(
        await affected(user(SAM), sql`update orders set status = 'roasted' where id = ${id.anaAtY}`),
      ).toBe(0);
      await expect(
        rows(user(SAM), sql`update orders set fee_cents = 0, total_cents = 1 where id = ${id.anaAtX}`),
      ).rejects.toThrow(/permission denied/);
    });

    it("can record handing an order over, as themselves and only for their own roastery", async () => {
      const handOver = (orderId: string | undefined, actor: string) =>
        sql`insert into order_event (order_id, kind, actor_kind, actor_user_id, proof)
            values (${orderId}, 'handed_over', 'roastery_member', ${actor}, 'name')`;

      await rows(user(SAM), handOver(id.benAtX, SAM));
      // Not for another roastery's order, and not in a colleague's name.
      await expect(rows(user(SAM), handOver(id.anaAtY, SAM))).rejects.toThrow(/row-level security/);
      await expect(rows(user(SAM), handOver(id.benAtX, OLA))).rejects.toThrow(/row-level security/);

      // The customer can see what happened to their order; another customer cannot.
      const seenByBen = await rows(
        user(BEN),
        sql<{ kind: string; proof: string }>`select kind, proof from order_event`,
      );
      expect(seenByBen).toEqual([{ kind: "handed_over", proof: "name" }]);
      expect(await rows(user(ANA), sql`select kind from order_event`)).toEqual([]);
    });

    it("staff cannot change roastery settings or the team; an owner can", async () => {
      expect(await affected(user(SAM), sql`update roastery set ships = true where id = ${id.x}`)).toBe(0);
      await expect(
        rows(
          user(SAM),
          sql`insert into roastery_member (roastery_id, user_id, role) values (${id.x}, 'friend', 'owner')`,
        ),
      ).rejects.toThrow(/row-level security/);

      expect(await affected(user(OLA), sql`update roastery set ships = true where id = ${id.x}`)).toBe(1);
      await rows(
        user(OLA),
        sql`insert into roastery_member (roastery_id, user_id, role) values (${id.x}, 'new_hire', 'staff')`,
      );
    });

    it("an owner cannot add themselves to someone else's roastery", async () => {
      await expect(
        rows(
          user(OLA),
          sql`insert into roastery_member (roastery_id, user_id, role) values (${id.y}, ${OLA}, 'owner')`,
        ),
      ).rejects.toThrow(/row-level security/);
      expect(
        await rows(user(OLA), sql`select user_id from roastery_member where roastery_id = ${id.y}`),
      ).toEqual([]);
    });
  });

  describe("the system actor", () => {
    it("sees everything it needs for checkout and settlement", async () => {
      expect(await rows(system, sql`select id from orders`)).toHaveLength(4);
      expect(await rows(system, sql`select id from fee_plan`)).toHaveLength(3);
      expect(await rows(system, sql`select contact_email from listing`)).toHaveLength(3);
    });

    it("moves a guest's orders to their account when the email is verified", async () => {
      const GUS = "user_gus";
      expect(await rows(user(GUS), sql`select id from orders`)).toEqual([]);

      // What the "view order" link does, as the system: the checkout gains a user id.
      await rows(system, sql`update checkout set user_id = ${GUS} where id = ${id.guestCheckout}`);

      const mine = await rows(user(GUS), sql<{ id: string }>`select id from orders`);
      expect(mine.map((r) => r.id)).toEqual([id.guestAtY]);
    });

    it("records listing events that only the system can read back", async () => {
      await rows(
        system,
        sql`insert into listing_event (listing_id, market_id, kind, visitor_key)
            select id, market_id, 'outbound_click', 'k1' from listing where id = ${id.listing}`,
      );
      const counted = await rows(
        system,
        sql<{
          n: number;
        }>`select count(*)::int as n from listing_event where listing_id = ${id.listing} and kind = 'outbound_click'`,
      );
      expect(counted[0]?.n).toBe(1);
    });

    it("has no place for who looked at a page, as the privacy page says (11.10)", async () => {
      const columns = await rows(
        system,
        sql<{
          name: string;
        }>`select column_name as name from information_schema.columns where table_name = 'listing_event' order by 1`,
      );
      expect(columns.map((c) => c.name)).toEqual([
        "id",
        "kind",
        "listing_id",
        "market_id",
        "occurred_at",
        "visitor_key",
      ]);
    });

    it("refuses to publish a coffee without a flavor family", async () => {
      await expect(
        rows(
          system,
          sql`insert into product (roastery_id, slug, name, status) values (${id.x}, 'no-flavor', 'x', 'published')`,
        ),
      ).rejects.toThrow(/product_published_coffee_has_flavor/);
    });

    it("refuses ready stock without a roast date", async () => {
      await expect(
        rows(system, sql`update product_variant set ready_quantity = 5 where id = ${id.xVariant}`),
      ).rejects.toThrow(/product_variant_ready_has_date/);
      expect(
        await affected(
          system,
          sql`update product_variant set ready_quantity = 5, ready_roasted_on = current_date where id = ${id.xVariant}`,
        ),
      ).toBe(1);
    });

    it("still cannot rewrite the ledgers: they are append-only for everyone", async () => {
      await expect(rows(system, sql`update points_ledger set delta = 1`)).rejects.toThrow(
        /permission denied/,
      );
      await expect(rows(system, sql`delete from posting`)).rejects.toThrow(/permission denied/);
      await expect(rows(system, sql`update order_event set note = 'edited'`)).rejects.toThrow(
        /permission denied/,
      );
      // Who looked goes after 13 months, but nobody can change it before. What we did goes only by the database's clock.
      await expect(rows(system, sql`update listing_event set kind = 'view'`)).rejects.toThrow(
        /permission denied/,
      );
      await expect(rows(system, sql`delete from audit_log`)).rejects.toThrow(/permission denied/);
    });
  });

  // Last, because it adds an order.
  it("an account takes over the address of a guest: the first touch counts, and we write to the new address", async () => {
    const [said] = await rows(
      system,
      sql<{ waits: string }>`
        with guest as (select customer_of('home@example.com') as id),
          paid as (
            insert into checkout (customer_id, status, total_cents) select id, 'paid', 2200 from guest returning id),
          ordered as (
            insert into orders (checkout_id, roastery_id, number, fulfillment, subtotal_cents, total_cents,
                                acquisition, order_seq, fee_bps, fee_cents, fee_snapshot, status, placed_at)
            select id, ${id.x}, 'T-HOME', 'pickup', 2200, 2200, 'roastery', 'first', 0, 0, '{}', 'placed', now() from paid
            returning id)
        insert into support_thread (email, order_id, about) select 'home@example.com', id, 'order' from ordered
        returning status as waits`,
    );
    expect(said?.waits).toBe("open");
    await rows(
      system,
      sql`insert into customer_roastery_link (roastery_id, customer_id, source, first_touch_at)
          select ${id.x}, id, case when user_id is null then 'roastery_qr' else 'platform' end,
                 case when user_id is null then date '2027-04-01' else date '2027-04-02' end
          from customer where email = 'home@example.com' or user_id = 'user_moves'`,
    );
    await rows(system, sql`update auth_user set email = 'home@example.com' where id = 'user_moves'`);
    expect(
      await rows(
        system,
        sql`select k.user_id, l.source, t.email::text from customer k join customer_roastery_link l on l.customer_id = k.id
            join orders o on o.customer_id = k.id join support_thread t on t.order_id = o.id where k.email = 'home@example.com'`,
      ),
    ).toEqual([{ user_id: "user_moves", source: "roastery_qr", email: "home@example.com" }]);
  });
});
