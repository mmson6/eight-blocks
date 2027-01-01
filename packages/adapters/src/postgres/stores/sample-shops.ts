import {
  addDays,
  atLocal,
  NOBODYS_INBOX,
  type PlainDate,
  promisedOn,
  SAMPLE_CITY_FOR_TRYING,
  SAMPLE_COFFEES,
  SAMPLE_ORDERS,
  SAMPLE_SHOP_FOR_TRYING,
  type SampleOrder,
  type SampleShops,
} from "@eightblocks/core";
import { sql } from "kysely";
import type { Scoped } from "../actor";
import { customerOf } from "../customer";
import { loadShops } from "../menu";
import { openRoastsAhead } from "../roasts-ahead";
import { asSystem } from "../roles";
import { freeCode } from "./pickup-code";

const DAYS = [0, 1, 2, 3, 4, 5, 6] as const;
const CLOSES_AT = 20 * 60;
const PICKUP_FROM = 8 * 60;
const GRAMS = { "12 oz": 340, "2 lb": 907 } as const;
const GRINDS = ["whole_bean", "drip", "espresso", "french_press"];

/** The one made-up shop for the people who try our apps (`use-cases/sample/shop.ts`). It is written here and nowhere else, always as our server. */
export function sampleShopStore(trx: Scoped, secrets: { code(length: number): string }): SampleShops {
  /** An account by its address. Somebody made up has one, too, because an order belongs to a person. */
  const person = async (email: string, name: string, at: Date): Promise<string> => {
    const { rows } = await sql<{
      id: string;
    }>`select person_for_trying(${email}, ${name}, ${at}) as id`.execute(trx);
    return rows[0]?.id ?? "";
  };

  /** Its coffees with their prices, and nothing that somebody else has added. */
  const coffees = async (shopId: string, day: PlainDate, at: Date) => {
    const rhythms = await trx
      .selectFrom("roast_schedule")
      .select("id")
      .where("roastery_id", "=", shopId)
      .execute();
    const slugs = SAMPLE_COFFEES.map((c) => c.slug);
    await trx
      .updateTable("product")
      .set({ status: "archived" })
      .where("roastery_id", "=", shopId)
      .where("slug", "not in", slugs)
      .execute();
    for (const [i, c] of SAMPLE_COFFEES.entries()) {
      const its = {
        name: c.name,
        status: "published" as const,
        sale_state: "on_sale" as const,
        flavor_family: c.taste,
        roast_level: c.roast,
        tasting_notes: [...c.notes],
        origin: c.origin,
        is_decaf: c.decaf ?? false,
        color: c.color,
        sort_order: i,
        on_sale_from: null,
        on_sale_until: null,
      };
      const product = await trx
        .insertInto("product")
        .values({
          roastery_id: shopId,
          slug: c.slug,
          published_at: at,
          created_at: at,
          updated_at: at,
          ...its,
        })
        .onConflict((x) => x.columns(["roastery_id", "slug"]).doUpdateSet(its))
        .returning("id")
        .executeTakeFirstOrThrow();
      const sizes = [
        { label: "12 oz" as const, cents: c.cents },
        ...(c.twoPounds ? [{ label: "2 lb" as const, cents: c.twoPounds }] : []),
      ];
      for (const [n, s] of sizes.entries()) {
        const ready = n === 0 && c.readyBags ? c.readyBags : 0;
        const row = {
          price_cents: s.cents,
          available: true,
          ready_quantity: ready,
          ready_roasted_on: ready > 0 ? addDays(day, -1) : null,
        };
        const known = await trx
          .updateTable("product_variant")
          .set(row)
          .where("product_id", "=", product.id)
          .where("size_label", "=", s.label)
          .executeTakeFirst();
        if (known.numUpdatedRows === 0n)
          await trx
            .insertInto("product_variant")
            .values({
              product_id: product.id,
              size_label: s.label,
              grams: GRAMS[s.label],
              grinds: GRINDS,
              sort_order: n,
              ...row,
            })
            .execute();
      }
      await trx
        .insertInto("product_roast_day")
        .values(rhythms.map((r) => ({ product_id: product.id, roast_schedule_id: r.id })))
        .onConflict((x) => x.doNothing())
        .execute();
    }
  };

  /** Somebody may have closed the shop, paused its orders, or moved a roast to see what happens. */
  const asItWas = async (shopId: string, day: PlainDate) => {
    await trx
      .updateTable("roastery")
      .set({
        name: SAMPLE_SHOP_FOR_TRYING.name,
        story: SAMPLE_SHOP_FOR_TRYING.story,
        status: "active",
        accepts_orders: true,
        pause_reason: null,
        paused_at: null,
        paused_until: null,
        held_because: null,
        held_note: null,
        held_by: null,
        held_at: null,
        pickup_enabled: true,
        ships: true,
        pickup_proof: "name",
        rings_here: true,
        mail_comes_at: null,
        shelf_counted_at: null,
        shelf_counted_by: null,
        sample_day: day,
      })
      .where("id", "=", shopId)
      .execute();
    await trx.deleteFrom("other_day").where("roastery_id", "=", shopId).execute();
    await trx.deleteFrom("pickup_window").where("roastery_id", "=", shopId).execute();
    // Whoever tries it sits anywhere on earth, so it never closes.
    await trx
      .insertInto("pickup_window")
      .values(
        DAYS.map((weekday) => ({
          roastery_id: shopId,
          weekday,
          opens_local: "00:00",
          closes_local: "23:59",
        })),
      )
      .execute();
    for (const weekday of DAYS) {
      const rhythm = {
        cutoff_local: "20:00",
        cutoff_days_before: 1,
        pickup_days_after: 1,
        pickup_from_local: "08:00",
        boxes_leave_days_after: 1,
        max_bags: null,
        every_weeks: 1,
        first_on: null,
      };
      await trx
        .insertInto("roast_schedule")
        .values({ roastery_id: shopId, weekday, ...rhythm })
        .onConflict((x) => x.columns(["roastery_id", "weekday"]).doUpdateSet(rhythm))
        .execute();
    }
  };

  /** The roast of yesterday is done, and that of today begins. */
  const roastOn = async (shopId: string, on: PlainDate, timeZone: string, roasted: string | null) => {
    const its = {
      cutoff_at: atLocal(addDays(on, -1), CLOSES_AT, timeZone),
      pickup_from: atLocal(addDays(on, 1), PICKUP_FROM, timeZone),
      boxes_leave_at: atLocal(addDays(on, 1), CLOSES_AT, timeZone),
      status: roasted ? ("roasted" as const) : ("closed" as const),
      roasted_at: roasted ? atLocal(on, 11 * 60, timeZone) : null,
      roasted_by: roasted,
      moved_from: null,
      move_reason: null,
      move_note: null,
      off_because: null,
      ask_again_at: null,
    };
    return trx
      .insertInto("roast")
      .values({ roastery_id: shopId, roast_on: on, ...its })
      .onConflict((x) => x.columns(["roastery_id", "roast_on"]).doUpdateSet(its))
      .returning(["id", "roast_on", "cutoff_at"])
      .executeTakeFirstOrThrow();
  };

  return {
    get: () =>
      asSystem(trx, async () => {
        const r = await trx
          .selectFrom("roastery")
          .select(["id", "timezone", "sample_day", "created_at", "updated_at"])
          .where("sample_day", "is not", null)
          .executeTakeFirst();
        return r ? { id: r.id, timeZone: r.timezone, day: r.sample_day } : null;
      }),

    make: (at) =>
      asSystem(trx, async () => {
        const { slug, name } = SAMPLE_CITY_FOR_TRYING;
        const shop = SAMPLE_SHOP_FOR_TRYING;
        // It lies where our first city lies, with the rules of that one. "planned": nobody can find it.
        await sql`
          insert into market (slug, name, status, timezone, center_lat, center_lng, center_city, center_region, center_postal_code,
                              shipping_regions, tax_filed_by, added_by)
          select ${slug}, ${name}, 'planned', m.timezone, m.center_lat, m.center_lng, ${name}, m.center_region, m.center_postal_code,
                 m.shipping_regions, m.tax_filed_by, 'our server'
          from market m order by m.created_at limit 1
          on conflict (slug) do nothing`.execute(trx);
        const { rows } = await sql<{ id: string }>`
          insert into roastery (market_id, timezone, slug, name, legal_name, legal_address, story, pickup_enabled, ships, status,
                                accepts_orders, claimed_at, sample_day)
          select m.id, m.timezone, ${shop.slug}, ${shop.name}, ${shop.name}, ${shop.street}, ${shop.story}, true, true, 'onboarding',
                 true, ${at}, '2000-01-01'
          from market m where m.slug = ${slug} returning id`.execute(trx);
        const id = rows[0]?.id ?? "";
        await sql`
          insert into listing (market_id, slug, name, status, roastery_id, street, city, region, postal_code, lat, lng)
          select m.id, ${shop.slug}, ${shop.name}, 'orderable', ${id}, ${shop.street}, m.center_city, m.center_region,
                 m.center_postal_code, m.center_lat, m.center_lng
          from market m where m.slug = ${slug}`.execute(trx);
        await trx
          .insertInto("roaster_machine")
          .values({
            roastery_id: id,
            name: shop.machine.name,
            largest_batch_lb: shop.machine.largestLb,
            smallest_batch_lb: shop.machine.smallestLb,
          })
          .execute();
      }),

    letIn: (shopId, who, at) =>
      asSystem(trx, async () => {
        const userId = await person(who.email, who.name, at);
        await trx
          .insertInto("roastery_member")
          .values({ roastery_id: shopId, user_id: userId, role: "owner" })
          .onConflict((x) => x.columns(["roastery_id", "user_id"]).doUpdateSet({ role: "owner" }))
          .execute();
        return userId;
      }),

    newDay: ({ id: shopId, timeZone }, day, reviewers, at) =>
      asSystem(trx, async () => {
        await sql`select clear_sample_orders(${shopId}::uuid)`.execute(trx);
        await asItWas(shopId, day);
        await coffees(shopId, day, at);
        const [owner = "our server"] = reviewers;
        const before = addDays(day, -1);
        const roasts = {
          yesterday: await roastOn(shopId, before, timeZone, owner),
          today: await roastOn(shopId, day, timeZone, null),
        };
        await openRoastsAhead(trx, at, shopId);
        const shop = (await loadShops(trx, at, [shopId])).get(shopId);
        if (!shop) throw new Error("The shop for trying is not there");
        const sizes = await trx
          .selectFrom("product_variant as v")
          .innerJoin("product as p", "p.id", "v.product_id")
          .select(["v.id", "v.size_label", "v.price_cents", "v.grams", "p.slug", "p.name"])
          .where("p.roastery_id", "=", shopId)
          .execute();

        const order = async (o: SampleOrder, userId: string, name: string) => {
          const roast = roasts[o.roasted];
          const isRoasted = o.roasted === "yesterday";
          const status = !isRoasted ? "placed" : o.get === "pickup" ? "ready" : "roasted";
          const lines = o.lines.map((l) => {
            const size = sizes.find((s) => s.slug === l.coffee && s.size_label === l.size);
            if (!size) throw new Error(`The shop for trying has no ${l.size} of ${l.coffee}`);
            return { ...l, size };
          });
          const total = lines.reduce((n, l) => n + l.size.price_cents * l.bags, 0);
          const placedAt = atLocal(addDays(roast.roast_on, -2), 9 * 60 + name.length, timeZone);
          const readyAt = atLocal(roast.roast_on, 14 * 60, timeZone);
          const cart = await trx
            .insertInto("checkout")
            .values({
              customer_id: customerOf(userId),
              user_id: userId,
              status: "paid",
              total_cents: 0,
              created_at: placedAt,
              paid_at: placedAt,
            })
            .returning(["id", "number"])
            .executeTakeFirstOrThrow();
          const { id } = await trx
            .insertInto("orders")
            .values({
              checkout_id: cart.id,
              user_id: userId,
              roastery_id: shopId,
              number: `EB-${cart.number}`,
              status,
              fulfillment: o.get,
              roast_id: roast.id,
              roast_date: roast.roast_on,
              change_until: roast.cutoff_at,
              pickup_code: await freeCode(trx, secrets, shopId),
              pickup_name: name,
              ship_to:
                o.get === "shipping"
                  ? JSON.stringify({
                      recipient: name,
                      street: "12 Sample Avenue",
                      unit: null,
                      city: shop.town ?? SAMPLE_CITY_FOR_TRYING.name,
                      region: shop.region,
                      postalCode: shop.postalCode ?? "",
                    })
                  : null,
              subtotal_cents: total,
              total_cents: total,
              acquisition: "platform",
              order_seq: "repeat",
              fee_bps: 0,
              fee_cents: 0,
              fee_snapshot: JSON.stringify({ rateBps: 0, cardFeeCents: 0, test: true }),
              tax_filed_by: shop.market.taxFiledBy,
              city_rules: JSON.stringify(promisedOn(shop.market)),
              is_test: true,
              is_sample: true,
              placed_at: placedAt,
              created_at: placedAt,
              ...(status === "ready"
                ? { ready_at: readyAt, hold_until: addDays(day, shop.market.holdDays) }
                : {}),
            })
            .returning("id")
            .executeTakeFirstOrThrow();
          await trx
            .insertInto("order_item")
            .values(
              lines.map((l) => ({
                order_id: id,
                product_variant_id: l.size.id,
                name_snapshot: l.size.name,
                size_snapshot: l.size.size_label,
                grams: l.size.grams,
                grind: l.grind,
                unit_price_cents: l.size.price_cents,
                quantity: l.bags,
                roast_id: roast.id,
                roasted_on: isRoasted ? roast.roast_on : null,
              })),
            )
            .execute();
          const byShop = { actor_kind: "roastery_member" as const, actor_user_id: owner };
          await trx
            .insertInto("order_event")
            .values([
              {
                order_id: id,
                kind: "placed",
                occurred_at: placedAt,
                actor_kind: "customer",
                actor_user_id: userId,
              },
              ...(isRoasted
                ? [
                    {
                      order_id: id,
                      kind: "roasted" as const,
                      occurred_at: atLocal(roast.roast_on, 11 * 60, timeZone),
                      ...byShop,
                    },
                  ]
                : []),
              ...(status === "ready"
                ? [{ order_id: id, kind: "ready" as const, occurred_at: readyAt, ...byShop }]
                : []),
            ])
            .execute();
        };

        const names = new Map(
          (
            await trx
              .selectFrom("auth_user")
              .select(["id", "name"])
              .where("id", "in", [...reviewers, ""])
              .execute()
          ).map((u) => [u.id, u.name]),
        );
        for (const o of SAMPLE_ORDERS) {
          if (o.who === "reviewer")
            for (const userId of reviewers) await order(o, userId, names.get(userId) || "Alex Reviewer");
          else {
            const email = `${o.who.toLowerCase().replaceAll(" ", ".")}@sample${NOBODYS_INBOX}`;
            await order(o, await person(email, o.who, at), o.who);
          }
        }
      }),
  };
}
