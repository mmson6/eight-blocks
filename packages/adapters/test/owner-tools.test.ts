import { OUR_PATHS } from "@eightblocks/core";
import { createTempDatabase, ensureApiLogin, MIGRATIONS_DIR, type TempDatabase } from "@eightblocks/testing";
import { type RawBuilder, sql } from "kysely";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { type Actor, createDatabase, type Database, migrate, withActor } from "../src";
import { accountsFor } from "./accounts";

// Claiming a page and managing coffees (docs/OWNERS.md), where the database must hold the rule.
const adminUrl = process.env.DATABASE_URL;
const OLA = "user_ola"; // owner of roastery X
const SAM = "user_sam"; // staff at X
const KIM = "user_kim"; // accountant of X
const YUN = "user_yun"; // owner of roastery Y
const MAX = "user_max"; // owns a page that sells nothing yet
const ZOE = "user_zoe"; // claims a page
const system: Actor = { kind: "system" };
const visitor: Actor = { kind: "visitor" };
const user = (userId: string): Actor => ({ kind: "user", userId });

describe.skipIf(!adminUrl)("owner tools", () => {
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
    await accountsFor(owner, OLA, SAM, KIM, YUN, MAX, "user_new", "user_tmp");
    const one = async (text: string, values: unknown[] = []) =>
      (await owner.query(text, values)).rows[0].id as string;
    try {
      const market = await one("select id from market where slug = 'chicago'");
      const roastery = (slug: string, status: string, claimed: string) =>
        one(
          `insert into roastery (market_id, timezone, slug, name, status, claimed_at)
           values ($1,'America/Chicago',$2,$2,$3, now() - $4::interval) returning id`,
          [market, slug, status, claimed],
        );
      id.x = await roastery("x-roasters", "active", "30 days");
      id.y = await roastery("y-roasters", "active", "30 days");
      id.page = await roastery("page-only", "page_only", "1 day");
      await owner.query(
        `insert into roastery_member (roastery_id, user_id, role)
         values ($1,$2,'owner'), ($1,$3,'staff'), ($1,$4,'accountant'), ($5,$6,'owner'), ($7,$8,'owner')`,
        [id.x, OLA, SAM, KIM, id.y, YUN, id.page, MAX],
      );
      const listing = (slug: string, roasteryId: string | null) =>
        one(
          "insert into listing (market_id, slug, name, region, street, phone, roastery_id) values ($1,$2,$2,'IL','1 Old St','773 555 0100',$3) returning id",
          [market, slug, roasteryId],
        );
      id.listingX = await listing("x-roasters", id.x);
      id.listingPage = await listing("page-only", id.page);
      id.free = await listing("nobody-yet", null);
      id.guji = await one(
        "insert into product (roastery_id, slug, name, status, flavor_family) values ($1,'guji','Guji','published','fruity_bright') returning id",
        [id.x],
      );
      id.early = await one(
        "insert into product (roastery_id, slug, name, status, flavor_family) values ($1,'early','Early','published','fruity_bright') returning id",
        [id.page],
      );
      id.bag = await one(
        "insert into product_variant (product_id, size_label, grams, price_cents) values ($1,'12 oz',340,2200) returning id",
        [id.guji],
      );
      id.tuesday = await one(
        "insert into roast_schedule (roastery_id, weekday, cutoff_local) values ($1,2,'18:00') returning id",
        [id.x],
      );
      id.claim = await one(
        "insert into listing_claim (listing_id, user_id, method, code_hash) values ($1,$2,'email_code','secret-hash') returning id",
        [id.free, ZOE],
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

  describe("the team", () => {
    it("staff mark a coffee sold out and add ready bags", async () => {
      expect(await affected(user(SAM), sql`update product set sale_state = 'sold_out'`)).toBe(1);
      expect(
        await affected(
          user(SAM),
          sql`update product_variant set ready_quantity = 6, ready_roasted_on = '2027-04-13' where id = ${id.bag}`,
        ),
      ).toBe(1);
    });

    it("staff cannot change a price, a name, or add and delete coffees", async () => {
      await expect(
        rows(user(SAM), sql`update product_variant set price_cents = 100 where id = ${id.bag}`),
      ).rejects.toThrow(/Only an owner can change this/);
      await expect(rows(user(SAM), sql`update product set name = 'x' where id = ${id.guji}`)).rejects.toThrow(
        /Only an owner can change this/,
      );
      await expect(
        rows(user(SAM), sql`insert into product (roastery_id, slug, name) values (${id.x}, 'n', 'n')`),
      ).rejects.toThrow(/row-level security/);
      expect(await affected(user(SAM), sql`delete from product where id = ${id.guji}`)).toBe(0);
    });

    it("an accountant sees no orders and no team list, only the shop's coffees by name", async () => {
      expect(await rows(user(KIM), sql`select id from orders`)).toHaveLength(0);
      expect(await rows(user(KIM), sql`select user_id from roastery_member`)).toEqual([{ user_id: KIM }]);
      expect(await affected(user(KIM), sql`update product set sale_state = 'on_sale'`)).toBe(0);
    });

    it("a roastery always keeps an owner, but can be handed over in one step", async () => {
      await expect(rows(user(OLA), sql`delete from roastery_member where user_id = ${OLA}`)).rejects.toThrow(
        /at least one owner/,
      );
      await expect(
        rows(user(OLA), sql`update roastery_member set role = 'staff' where user_id = ${OLA}`),
      ).rejects.toThrow(/at least one owner/);
      await withActor(db, system, async (trx) => {
        await sql`insert into roastery_member (roastery_id, user_id, role) values (${id.y}, 'user_new', 'owner')`.execute(
          trx,
        );
        await sql`delete from roastery_member where roastery_id = ${id.y} and user_id = ${YUN}`.execute(trx);
      });
      expect(await rows(user("user_new"), sql`select role from roastery_member`)).toEqual([
        { role: "owner" },
      ]);
    });

    it("removing somebody works at once", async () => {
      await rows(
        user(OLA),
        sql`insert into roastery_member (roastery_id, user_id, role) values (${id.x}, 'user_tmp', 'staff')`,
      );
      expect(await rows(user("user_tmp"), sql`select id from roast_schedule`)).not.toHaveLength(0);
      await rows(user(OLA), sql`delete from roastery_member where user_id = 'user_tmp'`);
      expect(await affected(user("user_tmp"), sql`update product set sale_state = 'on_sale'`)).toBe(0);
    });
  });

  describe("claiming", () => {
    it("the person who claims sees the state of the claim, never the code", async () => {
      expect(await rows(user(ZOE), sql`select status, method from listing_claim`)).toEqual([
        { status: "pending", method: "email_code" },
      ]);
      await expect(rows(user(ZOE), sql`select code_hash from listing_claim`)).rejects.toThrow(
        /permission denied/,
      );
      expect(await rows(user(OLA), sql`select status from listing_claim`)).toHaveLength(0);
    });

    it("a page that belongs to somebody cannot be given to somebody else", async () => {
      const give = (to: string | undefined | null) =>
        affected(system, sql`update listing set roastery_id = ${to ?? null} where id = ${id.listingX}`);
      await expect(give(id.y)).rejects.toThrow(/belongs to a roastery already/);
      expect(await give(null)).toBe(1);
      expect(await give(id.x)).toBe(1);
    });

    it("hours change at once, a new address waits for us in the first week", async () => {
      expect(
        await affected(
          user(MAX),
          sql`update listing set hours = '{"mon":"7-16"}' where id = ${id.listingPage}`,
        ),
      ).toBe(1);
      await expect(
        rows(user(MAX), sql`update listing set street = '9 New St' where id = ${id.listingPage}`),
      ).rejects.toThrow(/waits for our look in the first 7 days/);
      await rows(
        user(MAX),
        sql`insert into page_change (listing_id, field, old_value, new_value, asked_by)
            values (${id.listingPage}, 'address', '"1 Old St"', '"9 New St"', ${MAX})`,
      );
      expect(await rows(user(MAX), sql`select status from page_change`)).toEqual([{ status: "waiting" }]);
      expect(await rows(user(OLA), sql`select status from page_change`)).toHaveLength(0);
    });

    it("later a new phone or address shows at once, and we get a note to check it", async () => {
      const move = (street: string, phone: string) =>
        affected(
          user(OLA),
          sql`update listing set street = ${street}, phone = ${phone} where id = ${id.listingX}`,
        );
      expect(await move("2 New St", "773 555 0100")).toBe(1);
      expect(await move("3 New St", "773 555 0199")).toBe(1);
      // Changed twice before we looked: one note, with the first and the last.
      expect(
        await rows(
          system,
          sql`select field, old_value, new_value, asked_by, status from page_change where already_live order by field`,
        ),
      ).toEqual([
        {
          field: "address",
          old_value: "1 Old St, IL",
          new_value: "3 New St, IL",
          asked_by: OLA,
          status: "waiting",
        },
        {
          field: "phone",
          old_value: "773 555 0100",
          new_value: "773 555 0199",
          asked_by: OLA,
          status: "waiting",
        },
      ]);
    });

    it("an owner hears who asks for the page, staff and others do not", async () => {
      await rows(
        system,
        sql`insert into access_request (roastery_id, person_name, email, says, answer_by)
            values (${id.x}, 'Sam O', 'sam@example.com', 'works_there', now() + interval '3 days')`,
      );
      expect(await rows(user(OLA), sql`select person_name from access_request`)).toHaveLength(1);
      expect(await rows(user(SAM), sql`select person_name from access_request`)).toHaveLength(0);
      expect(await rows(user(YUN), sql`select person_name from access_request`)).toHaveLength(0);
      await expect(rows(user(OLA), sql`update access_request set answer = 'owner'`)).rejects.toThrow(
        /permission denied/,
      );
    });

    it("anyone can say a page is wrong, nobody can read what others said", async () => {
      await rows(visitor, sql`insert into listing_report (listing_id, kind) values (${id.free}, 'facts')`);
      await expect(rows(visitor, sql`select kind from listing_report`)).rejects.toThrow(/permission denied/);
    });

    it("an owner asks us to open the shop, and only we can say yes", async () => {
      const ask = (as: string, shop: string | undefined) =>
        rows(
          user(as),
          sql`insert into opening_check (roastery_id, sent_by, opens_at) values (${shop}, ${as}, now() + interval '4 days')`,
        );
      await ask(OLA, id.x);
      await expect(ask(OLA, id.x)).rejects.toThrow(/opening_check_waiting_idx/);
      await expect(ask(SAM, id.x)).rejects.toThrow(/row-level security/);
      await expect(ask(OLA, id.y)).rejects.toThrow(/row-level security/);
      await expect(rows(user(OLA), sql`update opening_check set answer = 'yes'`)).rejects.toThrow(
        /permission denied/,
      );
      // "Something has to change" always says what.
      const change = (what: string | null) =>
        rows(
          system,
          sql`update opening_check set answer = 'change', what_to_change = ${what}, answered_by = 'mike', answered_at = now()`,
        );
      await expect(change(null)).rejects.toThrow(/opening_check_check/);
      await change("The license photo is cut off at the bottom.");
      expect(await rows(user(OLA), sql`select answer, what_to_change from opening_check`)).toEqual([
        { answer: "change", what_to_change: "The license photo is cut off at the bottom." },
      ]);
      await ask(OLA, id.x);
    });

    it("the owner pauses and opens as they like, but cannot lift our pause", async () => {
      const takes = sql`select takes_orders from roastery where id = ${id.x}`;
      const flip = (on: boolean) =>
        affected(
          user(OLA),
          sql`update roastery set accepts_orders = ${on}, paused_at = ${on ? null : new Date()} where id = ${id.x}`,
        );
      expect(await flip(true)).toBe(1);
      expect(await rows(visitor, takes)).toEqual([{ takes_orders: true }]);
      expect(await flip(false)).toBe(1);
      expect(await rows(visitor, takes)).toEqual([{ takes_orders: false }]);

      await rows(system, sql`update roastery set held_because = 'license_ran_out' where id = ${id.x}`);
      expect(await flip(true)).toBe(1);
      expect(await rows(visitor, takes)).toEqual([{ takes_orders: false }]);
      await expect(rows(user(OLA), sql`update roastery set held_because = null`)).rejects.toThrow(
        /permission denied/,
      );
      const why = (who: Actor) => rows(who, sql`select app_held_because(${id.x}) as why`);
      expect(await why(user(SAM))).toEqual([{ why: "license_ran_out" }]);
      expect(await why(user(YUN))).toEqual([{ why: null }]);
      expect(await why(visitor)).toEqual([{ why: null }]);
      await expect(rows(visitor, sql`select held_because from roastery`)).rejects.toThrow(
        /permission denied/,
      );
      await rows(system, sql`update roastery set held_because = null, accepts_orders = false`);
    });

    it("whom we wrote to, whom we stopped and who works for us is nobody's business", async () => {
      await rows(
        system,
        sql`insert into listing_contact (listing_id, how, on_date, by_whom) values (${id.free}, 'email', '2027-04-01', 'mike')`,
      );
      for (const table of ["listing_contact", "account_stop", "email_change", "our_staff"]) {
        for (const who of [visitor, user(OLA)]) {
          await expect(rows(who, sql`select * from ${sql.table(table)}`), table).rejects.toThrow(
            /permission denied/,
          );
        }
      }
    });

    it("the short address on the counter card is made once, and is never one of ours", async () => {
      const name = (linkName: string, slug = "x-roasters") =>
        rows(system, sql`update roastery set link_name = ${linkName} where slug = ${slug}`);
      await expect(name("Blue Door")).rejects.toThrow(/roastery_link_name_is_short/);
      await expect(name("chicago")).rejects.toThrow(/a city of ours/);
      await name("bluedoor");
      await expect(name("bluedoor", "y-roasters")).rejects.toThrow(/link_name/);
      await expect(name("bluedoorroasters")).rejects.toThrow(/is printed on cards and bags/);
      // A city that opens later has to take another address than the one on somebody's counter.
      await expect(
        rows(
          system,
          sql`insert into market (slug, name, timezone, center_lat, center_lng) values ('bluedoor', 'Bluedoor, WI', 'America/Chicago', 43, -88)`,
        ),
      ).rejects.toThrow(/city_address_is_free/);
      // The owner reads it and cannot change it.
      expect(await rows(user(OLA), sql`select link_name from roastery where id = ${id.x}`)).toEqual([
        { link_name: "bluedoor" },
      ]);
      await expect(
        rows(user(OLA), sql`update roastery set link_name = 'other' where id = ${id.x}`),
      ).rejects.toThrow(/permission denied/);
      const [list] = await rows(
        system,
        sql<{
          d: string;
        }>`select pg_get_constraintdef(oid) as d from pg_constraint where conname = 'roastery_link_name_is_free'`,
      );
      expect([...(list?.d ?? "").matchAll(/'([a-z]+)'/g)].map((m) => m[1]).sort()).toEqual(
        [...OUR_PATHS].sort(),
      );
    });
    it("a page without orders is public, its coffees are not", async () => {
      expect(await rows(visitor, sql`select slug from roastery where id = ${id.page}`)).toHaveLength(1);
      expect(await rows(visitor, sql`select id from product where id = ${id.early}`)).toHaveLength(0);
      await expect(
        rows(system, sql`update roastery set accepts_orders = true where id = ${id.page}`),
      ).rejects.toThrow(/page_only_sells_nothing/);
    });
  });

  describe("when we change a rule, and the yearly question", () => {
    const planId = async (code: string) => {
      const [plan] = await rows(system, sql<{ id: string }>`select id from fee_plan where code = ${code}`);
      return plan?.id;
    };
    const putOn = async (code: string, starts: string, told: string | null = null) =>
      rows(
        system,
        sql`insert into roastery_fee_assignment (roastery_id, fee_plan_id, starts_at, told_at)
            values (${id.y}, ${await planId(code)}, ${starts}, ${told})`,
      );

    it("the first agreement starts when we like, a new one 30 days after our letter and with its changes", async () => {
      const version = (name: string, starts: string, told: string | null, changes: string[]) =>
        rows(
          system,
          sql`insert into agreement_version (version, starts_on, file_key, told_at, changes)
              values (${name}, ${starts}, 'text.pdf', ${told}, ${changes}::text[])`,
        );
      await version("1", "2027-04-01", null, []);
      await expect(version("2", "2027-06-01", null, [])).rejects.toThrow(/agreement_first_idx/);
      await expect(version("2", "2027-06-01", "2027-05-01T15:00:00Z", [])).rejects.toThrow(
        /says_what_changes/,
      );
      await expect(
        version("2", "2027-05-30", "2027-05-01T15:00:00Z", ["Payouts on Thursday"]),
      ).rejects.toThrow(/agreement_needs_notice/);
      await version("2", "2027-05-31", "2027-05-01T15:00:00Z", ["Payouts on Thursday"]);
      expect(await rows(visitor, sql`select version from agreement_version order by 1`)).toHaveLength(2);
    });

    it("before a shop signs we are free, afterwards a higher fee needs 30 days", async () => {
      await putOn("partner", "2027-04-01T00:00:00Z");
      await rows(
        system,
        sql`insert into roastery_agreement (roastery_id, version, signed_by, signed_name, signed_title, fee_plan_id)
            values (${id.y}, '1', ${YUN}, 'Yun Park', 'Owner', ${await planId("partner")})`,
      );
      const needsNotice = /30 days after the shop was told/;
      await expect(putOn("standard", "2027-06-01T00:00:00Z")).rejects.toThrow(needsNotice);
      await expect(putOn("standard", "2027-06-01T00:00:00Z", "2027-05-20T00:00:00Z")).rejects.toThrow(
        needsNotice,
      );
      await putOn("standard", "2027-06-01T00:00:00Z", "2027-05-01T00:00:00Z");
      // Less money for us can start at once.
      await putOn("friend_trial", "2027-07-01T00:00:00Z");
    });

    it("a shop opens on the plan it signed or on a cheaper one, never on a dearer one", async () => {
      const shop = async (slug: string, signed: string, months: number | null) => {
        const [made] = await rows(
          system,
          sql<{ id: string }>`insert into roastery (market_id, timezone, slug, name, status)
            select id, timezone, ${slug}, ${slug}, 'onboarding' from market where slug = 'chicago' returning id`,
        );
        await rows(
          system,
          sql`insert into roastery_agreement
                (roastery_id, version, signed_by, signed_name, signed_title, fee_plan_id, fee_plan_months)
              values (${made?.id}, '1', 'somebody', 'Kim Doyle', 'Owner', ${await planId(signed)}, ${months})`,
        );
        return made?.id;
      };
      // In one transaction, as the clock job does it: the plan first, then the door.
      const open = async (shopId: string | undefined, plan: string | null) => {
        const planNow = plan && (await planId(plan));
        return withActor(db, system, async (trx) => {
          if (planNow) {
            await sql`insert into roastery_fee_assignment (roastery_id, fee_plan_id, starts_at, ends_at)
                      values (${shopId}, ${planNow}, now(), now() + interval '6 months')`.execute(trx);
          }
          await sql`update roastery set status = 'active' where id = ${shopId}`.execute(trx);
        });
      };
      const early = await shop("early-partner", "partner", 6);
      await expect(open(early, null)).rejects.toThrow(/signed a cheaper fee plan/);
      await expect(open(early, "standard")).rejects.toThrow(/signed a cheaper fee plan/);
      await open(early, "partner");
      // After it has opened, the pause and the way back do not ask again.
      await rows(system, sql`update roastery set status = 'paused' where id = ${early}`);
      await rows(system, sql`update roastery set status = 'active' where id = ${early}`);
      await open(await shop("trial-instead", "partner", 6), "friend_trial");
      await open(await shop("eleventh", "standard", null), null);
    });

    it("a signature without the fees that were on the page is refused", async () => {
      await expect(
        rows(
          system,
          sql`insert into roastery_agreement (roastery_id, version, signed_by, signed_name, signed_title)
              values (${id.x}, '1', ${OLA}, 'Ola Berg', 'Owner')`,
        ),
      ).rejects.toThrow(/fee_plan_id/);
    });

    it("a trial cannot be cut short without telling the shop", async () => {
      const end = (ends: string, told: string | null) =>
        rows(
          system,
          sql`update roastery_fee_assignment set ends_at = ${ends}, told_at = ${told}
              where roastery_id = ${id.y} and starts_at = '2027-07-01T00:00:00Z'`,
        );
      await expect(end("2027-08-01T00:00:00Z", null)).rejects.toThrow(/30 days after the shop was told/);
      await end("2027-08-01T00:00:00Z", "2027-07-02T00:00:00Z");
      await end("2027-12-01T00:00:00Z", null);
    });

    it("the rates of a plan stay as they are once a shop has it", async () => {
      await expect(rows(system, sql`update fee_rule set rate_bps = rate_bps + 100`)).rejects.toThrow(
        /Make a new version with a first day/,
      );
      await expect(rows(system, sql`delete from fee_rule`)).rejects.toThrow(
        /Make a new version with a first day/,
      );
    });

    it("an owner says once a year that everything is right, with their own name, and it stays", async () => {
      await rows(
        system,
        sql`insert into details_check (roastery_id, year) values (${id.x}, 2028), (${id.y}, 2028)`,
      );
      const answer = (as: string, name = as) =>
        affected(
          user(as),
          sql`update details_check set answered_at = now(), answered_by = ${name}, changed = '{phone}' where answered_at is null`,
        );
      expect(await answer(SAM)).toBe(0);
      await expect(answer(OLA, "somebody else")).rejects.toThrow(/row-level security/);
      expect(await answer(OLA)).toBe(1);
      expect(
        await affected(user(OLA), sql`update details_check set changed = '{}' where roastery_id = ${id.x}`),
      ).toBe(0);
      expect(await rows(user(SAM), sql`select year from details_check`)).toHaveLength(0);
      // Only their own: the other shop's question is still open.
      expect(
        await rows(system, sql`select roastery_id from details_check where answered_at is null`),
      ).toEqual([{ roastery_id: id.y }]);
      await expect(
        rows(system, sql`insert into details_check (roastery_id, year) values (${id.x}, 2028)`),
      ).rejects.toThrow(/details_check_pkey/);
    });
  });

  describe("coffees", () => {
    it("a price change is remembered with who and when, and stays on record", async () => {
      await rows(user(OLA), sql`update product_variant set price_cents = 2300 where id = ${id.bag}`);
      expect(await rows(user(OLA), sql`select old_cents, new_cents, changed_by from price_change`)).toEqual([
        { old_cents: 2200, new_cents: 2300, changed_by: OLA },
      ]);
      expect(await rows(user(SAM), sql`select id from price_change`)).toHaveLength(0);
      await expect(rows(system, sql`delete from price_change`)).rejects.toThrow(/permission denied/);
      expect(await rows(user(OLA), sql`select last_changed_by from product where id = ${id.guji}`)).toEqual([
        { last_changed_by: SAM }, // sold out, marked by Sam: a price is a line of the size
      ]);
    });

    it("the first day on sale is kept, so followers hear of a coffee once", async () => {
      const day = async (status: string) => {
        await rows(user(OLA), sql`update product set status = ${status} where id = ${id.guji}`);
        const [coffee] = await rows(
          system,
          sql<{ published_at: Date | null }>`select published_at from product where id = ${id.guji}`,
        );
        return coffee?.published_at;
      };
      const first = await day("published");
      expect(first).toBeInstanceOf(Date);
      expect(await day("draft")).toEqual(first);
      expect(await day("published")).toEqual(first);
    });

    it("flavored coffee needs its ingredients, organic coffee its certificate", async () => {
      await expect(
        rows(user(OLA), sql`update product set is_flavored = true where id = ${id.guji}`),
      ).rejects.toThrow(/lists_ingredients/);
      await expect(
        rows(user(OLA), sql`update product set is_organic = true where id = ${id.guji}`),
      ).rejects.toThrow(/organic_has_paper/);
    });

    it("mugs cannot be put up for sale here", async () => {
      await expect(
        rows(
          user(OLA),
          sql`insert into product (roastery_id, slug, name, kind) values (${id.x},'mug','Mug','goods')`,
        ),
      ).rejects.toThrow(/product_kind_check/);
      await rows(
        user(OLA),
        sql`insert into counter_item (roastery_id, name, price_cents) values (${id.x}, 'Mug', 1600)`,
      );
      expect(await rows(visitor, sql`select name from counter_item`)).toEqual([{ name: "Mug" }]);
    });

    it("everybody sees on which day a coffee is roasted, only managers set it", async () => {
      const set = (who: string) =>
        rows(
          user(who),
          sql`insert into product_roast_day (product_id, roast_schedule_id) values (${id.guji}, ${id.tuesday})`,
        );
      await expect(set(SAM)).rejects.toThrow(/row-level security/);
      await set(OLA);
      expect(await rows(visitor, sql`select product_id from product_roast_day`)).toHaveLength(1);
    });

    it("a set holds only coffees of the same roastery", async () => {
      const [set] = await rows(
        user(OLA),
        sql<{
          id: string;
        }>`insert into product (roastery_id, slug, name, kind) values (${id.x},'three','Three','set') returning id`,
      );
      const add = (coffee: string | undefined) =>
        rows(
          user(OLA),
          sql`insert into product_set_item (set_id, product_id, grams) values (${set?.id}, ${coffee}, 170)`,
        );
      await add(id.guji);
      await expect(add(id.early)).rejects.toThrow(/row-level security/);
    });

    it("a photo we turned away is seen by the shop, not by customers", async () => {
      await rows(
        system,
        sql`insert into product_photo (product_id, file_key, alt, status, turned_away_reason)
            values (${id.guji}, 'k1', 'Bag', 'turned_away', 'text_in_picture'), (${id.guji}, 'k2', 'Bag', 'ready', null)`,
      );
      expect(await rows(visitor, sql`select file_key from product_photo`)).toEqual([{ file_key: "k2" }]);
      expect(await rows(user(OLA), sql`select file_key from product_photo`)).toHaveLength(2);
    });

    it("the nightly look at their store asks once, not every night", async () => {
      const found = () =>
        rows(
          system,
          sql`insert into store_change (roastery_id, product_id, import_ref, kind, here, there)
              values (${id.x}, ${id.guji}, 'guji', 'price', '2300', '2400')`,
        );
      await found();
      await expect(found()).rejects.toThrow(/store_change_waiting_idx/);
      expect(await rows(user(OLA), sql`select kind from store_change`)).toHaveLength(1);
      expect(await rows(user(SAM), sql`select kind from store_change`)).toHaveLength(0);
    });
  });
});
