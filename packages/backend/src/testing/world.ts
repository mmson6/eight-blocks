import { createDatabase, type Database, type DB, openRoastsAhead, type Scoped } from "@eightblocks/adapters";
import type { Clock } from "@eightblocks/core";
import type { Insertable } from "kysely";
import { type RawBuilder, sql } from "kysely";
import { FAR_AWAY, NEIGHBORHOODS, type SampleListing, type SampleShop } from "./samples";

export interface PersonInWorld {
  readonly id: string;
  readonly email: string;
  readonly name: string;
}

export interface ShopInWorld {
  readonly id: string;
  readonly slug: string;
  readonly name: string;
  readonly listingId: string;
  /** By the key of the sample: the coffee, and its sizes by label. */
  readonly coffees: Readonly<
    Record<string, { readonly id: string; readonly slug: string; readonly sizes: Record<string, string> }>
  >;
}

const slugOf = (name: string): string =>
  name
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

/**
 * Makes shops, coffees and people for a test, written as the owner of the tables, the way a seed is. What a
 * person would do on a page (order, hand over, claim) a test does through the API instead.
 */
export class World {
  readonly db: Database;
  private count = 0;

  constructor(
    ownerUrl: string,
    private readonly clock: Clock,
  ) {
    this.db = createDatabase(ownerUrl, { connections: 2 });
  }

  close(): Promise<void> {
    return this.db.destroy();
  }

  /** Nobody can change this row anymore, until somebody mends it. */
  async breakRow(table: string, id: string): Promise<() => Promise<void>> {
    const name = sql.id(`broken_${++this.count}`);
    await sql`create function ${name}() returns trigger language plpgsql as
      $$ begin raise exception 'This row is broken'; end $$`.execute(this.db);
    await sql`create trigger ${name} before update or delete on ${sql.table(table)}
      for each row when (old.id = ${sql.lit(id)}) execute function ${name}()`.execute(this.db);
    return async () => {
      await sql`drop function ${name} cascade`.execute(this.db);
    };
  }

  async market(slug = "chicago") {
    return this.db.selectFrom("market").selectAll().where("slug", "=", slug).executeTakeFirstOrThrow();
  }

  /** The city areas, once. */
  async areas(): Promise<ReadonlyMap<string, string>> {
    const market = await this.market();
    await this.db
      .insertInto("neighborhood")
      .values(
        NEIGHBORHOODS.map((n) => ({
          market_id: market.id,
          slug: n.slug,
          name: n.name,
          kind: "town" in n ? ("suburb" as const) : ("city_area" as const),
          center_lat: n.at[0],
          center_lng: n.at[1],
        })),
      )
      .onConflict((c) => c.doNothing())
      .execute();
    const rows = await this.db.selectFrom("neighborhood").select(["id", "slug"]).execute();
    const bySlug = new Map(rows.map((r) => [r.slug, r.id]));
    await this.db
      .insertInto("postal_area")
      .values([
        ...NEIGHBORHOODS.map((n) => ({
          postal_code: n.zip as string,
          city: "town" in n ? (n.town as string) : "Chicago",
          region: "IL",
          lat: n.at[0] as number,
          lng: n.at[1] as number,
          neighborhood_id: bySlug.get(n.slug) ?? null,
        })),
        {
          postal_code: FAR_AWAY.zip,
          city: FAR_AWAY.city,
          region: FAR_AWAY.region,
          lat: FAR_AWAY.at[0],
          lng: FAR_AWAY.at[1],
          neighborhood_id: null,
        },
      ])
      .onConflict((c) => c.doNothing())
      .execute();
    return bySlug;
  }

  async person(o: { readonly email?: string; readonly name?: string } = {}): Promise<PersonInWorld> {
    const n = ++this.count;
    const person = {
      id: `user_${n}_${Math.random().toString(36).slice(2, 8)}`,
      email: o.email ?? `person${n}@example.com`,
      name: o.name ?? `Person ${n}`,
    };
    await this.db
      .insertInto("auth_user")
      .values({ ...person, email_verified: true })
      .execute();
    return person;
  }

  /** Every session of this person was proven with a passkey just now. */
  async showedPasskey(userId: string): Promise<void> {
    await this.db
      .updateTable("auth_session")
      .set({ with_passkey_at: this.clock.now() })
      .where("user_id", "=", userId)
      .execute();
    await sql`update our_staff set passkey_of = ${userId} where email = (select email from auth_user where id = ${userId})`.execute(
      this.db,
    );
  }

  async personBy(email: string): Promise<PersonInWorld | null> {
    const found = await this.db
      .selectFrom("auth_user")
      .select(["id", "email", "name"])
      .where("email", "=", email)
      .executeTakeFirst();
    return found ?? null;
  }

  /** The whole city of the designs. */
  async city(o: { readonly shops: readonly SampleShop[]; readonly listings: readonly SampleListing[] }) {
    await this.db.updateTable("market").set({ status: "live" }).where("slug", "=", "chicago").execute();
    // The first ten shops are partners: 20% of a first order, 10% of the ones after it.
    for (const s of o.shops) await this.shop(s, { plan: "partner" });
    for (const l of o.listings) await this.listing(l);
    await this.ourPeople();
  }

  /** Our own people of the designs: one of them may do everything (Web 10.17). */
  private async ourPeople() {
    const added = { added_by: "migration", added_at: this.clock.now(), passkey_since: this.clock.now() };
    await this.db
      .insertInto("our_staff")
      .values([
        // The first of us, a minute before everybody else.
        {
          email: "mike@eightblocks.example",
          name: "Mike Son",
          can: "everything",
          ...added,
          added_at: new Date(added.added_at.getTime() - 60_000),
        },
        { email: "jamie@eightblocks.example", name: "Jamie Cole", can: "answer_customers", ...added },
      ])
      .onConflict((c) => c.doNothing())
      .execute();
  }

  /** A roastery that has not joined. */
  async listing(l: SampleListing): Promise<{ readonly id: string; readonly slug: string }> {
    const market = await this.market();
    const areas = await this.areas();
    return this.db
      .insertInto("listing")
      .values({
        market_id: market.id,
        slug: l.slug,
        name: l.name,
        street: l.street,
        city: l.neighborhood === "oak-park" ? "Oak Park" : "Chicago",
        region: "IL",
        postal_code: l.postalCode,
        lat: l.at[0],
        lng: l.at[1],
        neighborhood_id: areas.get(l.neighborhood) ?? null,
        website_url: l.website ?? null,
        phone: l.phone ?? null,
        contact_email: l.email ?? null,
        price_low_cents: l.prices?.[0] ?? null,
        price_high_cents: l.prices?.[1] ?? null,
        sells_online: l.sellsOnline,
        free_shipping_threshold_cents: l.freeShippingFrom ?? null,
        verified_on: l.checkedOn as DB["shipping_estimate"]["looked_up_on"],
        verified_by: "desk",
        hours: l.hours ? JSON.stringify(l.hours) : null,
      })
      .returning(["id", "slug"])
      .executeTakeFirstOrThrow();
  }

  /** One statement, as the owner of the tables. */
  async run(statement: RawBuilder<unknown>): Promise<void> {
    await statement.execute(this.db);
  }

  /** Sets columns of the rows of one table, by the names the table has. Only for tests. */
  async change(
    table: string,
    where: Readonly<Record<string, unknown>>,
    set: Readonly<Record<string, unknown>>,
  ): Promise<void> {
    const and = Object.entries(where).map(([k, v]) => sql`${sql.ref(k)} = ${v}`);
    const values = Object.entries(set).map(([k, v]) => sql`${sql.ref(k)} = ${v}`);
    await sql`update ${sql.table(table)} set ${sql.join(values)} where ${sql.join(and, sql` and `)}`.execute(
      this.db,
    );
  }

  /** The first version of the agreement. Shops of the samples have signed it. */
  private async agreement(): Promise<string> {
    const version = "2026-12-01";
    await this.db
      .insertInto("agreement_version")
      .values({ version, starts_on: version as never, file_key: `agreements/${version}.pdf`, changes: [] })
      .onConflict((c) => c.doNothing())
      .execute();
    return version;
  }

  /** A license that holds and a signature, so that the question of the night lets the shop go on. */
  private async papers(shopId: string, signedBy: string, plan: string): Promise<void> {
    const version = await this.agreement();
    await this.db
      .insertInto("roastery_license")
      .values({
        roastery_id: shopId,
        kind: "retail_food",
        number: "2894410",
        file_key: "private/licenses/demo.jpg",
        valid_until: "2029-05-31" as never,
        status: "approved",
        decided_at: new Date("2026-12-29T16:00:00Z"),
        created_at: new Date("2026-12-28T16:00:00Z"),
      })
      .execute();
    await sql`
      insert into roastery_agreement
        (roastery_id, version, signed_by, signed_name, signed_title, signed_at, fee_plan_id, fee_plan_months)
      select ${shopId}, ${version}, 'sample', ${signedBy}, 'Owner', '2026-12-28T16:05:00Z', p.id,
             case when p.code = 'partner' then 6 end
      from fee_plan p where p.code = ${plan}`.execute(this.db);
  }

  async member(shop: ShopInWorld, person: PersonInWorld, role: "owner" | "manager" | "staff" | "accountant") {
    await this.db
      .insertInto("roastery_member")
      .values({ roastery_id: shop.id, user_id: person.id, role })
      .execute();
  }

  /** An open shop with its coffees, hours and roast days, like the samples of the designs. */
  async shop(
    sample: SampleShop,
    o: {
      readonly plan?: "standard" | "partner" | "friend_trial";
      readonly change?: Partial<Insertable<DB["roastery"]>>;
      /** For a second copy of the same sample. */
      readonly as?: string;
    } = {},
  ): Promise<ShopInWorld> {
    const market = await this.market();
    const areas = await this.areas();
    const slug = o.as ?? sample.slug;
    const roastery = await this.db
      .insertInto("roastery")
      .values({
        market_id: market.id,
        timezone: market.timezone,
        slug,
        name: sample.name,
        legal_name: sample.legalName,
        legal_address: `${sample.street}, Chicago, IL ${sample.postalCode}`,
        story: sample.story,
        link_name: o.as ? slugOf(o.as).replaceAll("-", "") : sample.linkName,
        pickup_enabled: true,
        ships: true,
        free_shipping_threshold_cents: sample.freeShippingFrom,
        status: "onboarding",
        payouts_enabled: true,
        accepts_orders: true,
        stripe_account_id: `acct_${slug}`,
        bank_last4: "2207",
        tax_account: "4412-9087",
        // Long ago, so their page is no longer in its first week.
        claimed_at: new Date("2026-06-01T15:00:00Z"),
        ...o.change,
      })
      .returning("id")
      .executeTakeFirstOrThrow();
    const listing = await this.db
      .insertInto("listing")
      .values({
        market_id: market.id,
        slug,
        name: sample.name,
        status: "orderable",
        roastery_id: roastery.id,
        street: sample.street,
        city: "Chicago",
        region: "IL",
        postal_code: sample.postalCode,
        lat: sample.at[0],
        lng: sample.at[1],
        phone: sample.phone,
        neighborhood_id: areas.get(sample.neighborhood) ?? null,
      })
      .returning("id")
      .executeTakeFirstOrThrow();
    if (sample.pictures) {
      await this.db
        .insertInto("listing_photo")
        .values(
          sample.pictures.map((p, i) => ({
            listing_id: listing.id,
            url: `demo/${p}.jpg`,
            source: "own" as const,
            sort_order: i,
          })),
        )
        .execute();
    }
    await this.db
      .insertInto("pickup_window")
      .values(
        sample.hours.map((h) => ({
          roastery_id: roastery.id,
          weekday: h.weekday,
          opens_local: h.opens,
          closes_local: h.closes,
        })),
      )
      .execute();
    await this.db
      .insertInto("shipping_estimate")
      .values(
        (
          [
            [907, 550],
            [2268, 890],
            [4536, 1240],
          ] as const
        ).map(([up_to_grams, price_cents]) => ({
          roastery_id: roastery.id,
          up_to_grams,
          price_cents,
          days_min: 2,
          days_max: 3,
          looked_up_on: "2027-04-11" as DB["shipping_estimate"]["looked_up_on"],
        })),
      )
      .execute();
    await this.papers(roastery.id, sample.legalName, o.plan ?? "standard");
    if (o.plan && o.plan !== "standard") {
      const plan = await this.db
        .selectFrom("fee_plan")
        .select("id")
        .where("code", "=", o.plan)
        .executeTakeFirstOrThrow();
      await this.db
        .insertInto("roastery_fee_assignment")
        .values({
          roastery_id: roastery.id,
          fee_plan_id: plan.id,
          starts_at: new Date("2027-01-01T00:00:00Z"),
        })
        .execute();
    }

    const rhythms = new Map<number, string>();
    for (const r of sample.roasts) {
      const row = await this.db
        .insertInto("roast_schedule")
        .values({
          roastery_id: roastery.id,
          weekday: r.weekday,
          cutoff_local: r.closes,
          cutoff_days_before: r.daysBefore,
          pickup_days_after: r.pickupAfter,
          pickup_from_local: r.pickupFrom,
          boxes_leave_days_after: r.boxesAfter,
          max_bags: r.maxBags ?? null,
        })
        .returning("id")
        .executeTakeFirstOrThrow();
      rhythms.set(r.weekday, row.id);
    }

    const coffees: Record<string, { id: string; slug: string; sizes: Record<string, string> }> = {};
    for (const [i, c] of sample.coffees.entries()) {
      const product = await this.db
        .insertInto("product")
        .values({
          roastery_id: roastery.id,
          slug: slugOf(c.name),
          name: c.name,
          status: "published",
          flavor_family: c.taste,
          roast_level: c.roast,
          tasting_notes: [...c.notes],
          origin: c.origin ?? null,
          producer: c.producer ?? null,
          process: c.process ?? null,
          variety: c.variety ?? null,
          grown_at: c.grownAt ?? null,
          is_decaf: c.decaf ?? false,
          color: c.color ?? null,
          best_from_day: c.best?.[0] ?? null,
          best_until_day: c.best?.[1] ?? null,
          sort_order: i,
          created_at: new Date("2027-03-02T15:00:00Z"),
          updated_at: new Date("2027-04-02T15:00:00Z"),
        })
        .returning(["id", "slug"])
        .executeTakeFirstOrThrow();
      const sizes: Record<string, string> = {};
      const wanted = [
        { label: "12 oz", grams: 340, cents: c.cents },
        ...(c.twoPounds ? [{ label: "2 lb", grams: 907, cents: c.twoPounds }] : []),
      ];
      for (const [n, s] of wanted.entries()) {
        const row = await this.db
          .insertInto("product_variant")
          .values({
            product_id: product.id,
            size_label: s.label,
            grams: s.grams,
            price_cents: s.cents,
            grinds: ["whole_bean", "drip", "espresso", "french_press"],
            sort_order: n,
            ...(c.ready && n === 0
              ? {
                  ready_quantity: c.ready.bags,
                  ready_roasted_on: c.ready.on as DB["shipping_estimate"]["looked_up_on"],
                }
              : {}),
          })
          .returning("id")
          .executeTakeFirstOrThrow();
        sizes[s.label] = row.id;
      }
      await this.db
        .insertInto("product_photo")
        .values({
          product_id: product.id,
          file_key: `demo/${c.key}.jpg`,
          alt: `Bag of ${c.name}`,
          cut_key: `demo/cut/${c.key}.webp`,
          cut_tried: true,
        })
        .execute();
      if (c.brew) {
        await this.db
          .insertInto("brew_recipe")
          .values({
            product_id: product.id,
            method: c.brew.method,
            coffee_g: c.brew.coffee,
            water_g: c.brew.water,
            water_c: c.brew.celsius,
            steps: JSON.stringify(c.brew.steps),
          })
          .execute();
      }
      const on = c.days.flatMap((d) => rhythms.get(d) ?? []);
      if (on.length > 0) {
        await this.db
          .insertInto("product_roast_day")
          .values(on.map((roast_schedule_id) => ({ product_id: product.id, roast_schedule_id })))
          .execute();
      }
      coffees[c.key] = { ...product, sizes };
    }

    // A second copy of a shop has no team of its own, because an email belongs to one person.
    for (const m of o.as ? [] : sample.team) {
      const person = (await this.personBy(m.email)) ?? (await this.person(m));
      await this.db
        .insertInto("roastery_member")
        .values({ roastery_id: roastery.id, user_id: person.id, role: m.role })
        .execute();
    }

    if (sample.machine) {
      await this.db
        .insertInto("roaster_machine")
        .values({
          roastery_id: roastery.id,
          name: sample.machine.name,
          largest_batch_lb: sample.machine.largestLb,
          smallest_batch_lb: sample.machine.smallestLb,
        })
        .execute();
    }

    await this.db.updateTable("roastery").set({ status: "active" }).where("id", "=", roastery.id).execute();
    await this.db
      .transaction()
      .execute((trx) => openRoastsAhead(trx as Scoped, this.clock.now(), roastery.id));
    return { id: roastery.id, slug, name: sample.name, listingId: listing.id, coffees };
  }
}
