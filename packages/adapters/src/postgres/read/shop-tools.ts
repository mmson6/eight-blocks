import {
  addDays,
  atLocal,
  LOSS_OF_LEVEL_BPS,
  localTime,
  type MenuShop,
  NotFound,
  type OffRecord,
  type PageRecord,
  type PlainDate,
  type PlannedRoast,
  plainDate,
  type RhythmRecord,
  suggestLinkName,
  weekday,
} from "@eightblocks/core";
import { sql } from "kysely";
import { type Scoped, withLook } from "../actor";
import { loadShops } from "../menu";
import { asSystem } from "../roles";
import { dayStore, loadPlanned, loadRhythms } from "../stores/days";
import { mustWorkAt } from "../stores/shops";
import { makeTx } from "../unit";
import type { At, WorkPageDeps } from "./work-base";

// Days, place, page, links and the roaster of a shop, for the pages where its owner changes them (Web 8.6 to 8.10,
// 8.18, 8.25).

export interface DaysOnPage {
  readonly rhythms: readonly RhythmRecord[];
  readonly planned: readonly PlannedRoast[];
  readonly off: readonly (OffRecord & { readonly skipped: readonly PlainDate[] })[];
  readonly coffees: readonly { readonly id: string; readonly name: string }[];
  readonly shop: MenuShop;
  /** What a visitor reads right now. */
  readonly seen: PlannedRoast | null;
  /** Green pounds in their largest batch, and what a roast loses here on average. */
  readonly machine: { readonly largestLb: number; readonly lossBps: number } | null;
}
export interface PlaceOnPage {
  readonly shop: MenuShop;
  readonly note: string | null;
  readonly proof: "name" | "code";
  /** Changes that wait for our look. */
  readonly waits: readonly {
    readonly field: "name" | "address" | "phone";
    readonly now: string;
    readonly after: string;
  }[];
  /** So many regular orders go on, by how they are had. */
  readonly regular: { readonly pickup: number; readonly shipping: number };
}

/** What happened on the public page last month. Counted without names, so it says how many times, not who. */
async function seenLastMonth(trx: Scoped, listingId: string, today: PlainDate, zone: string) {
  const until = plainDate(`${today.slice(0, 7)}-01`);
  const month = plainDate(`${addDays(until, -1).slice(0, 7)}-01`);
  return asSystem(trx, async () => {
    const { rows } = await sql<{ views: number; website: number; directions: number; asked: number }>`
      select count(*) filter (where e.kind = 'view')::int as views,
             count(*) filter (where e.kind = 'outbound_click')::int as website,
             count(*) filter (where e.kind = 'directions_click')::int as directions,
             (select count(*)::int from notify_request n where n.listing_id = ${listingId}::uuid) as asked
      from listing_event e
      where e.listing_id = ${listingId}::uuid
        and e.occurred_at >= ${atLocal(month, 0, zone)} and e.occurred_at < ${atLocal(until, 0, zone)}`.execute(
      trx,
    );
    return { month, ...(rows[0] ?? { views: 0, website: 0, directions: 0, asked: 0 }) };
  });
}

export function makeShopToolPages({ database, clock, secrets }: WorkPageDeps) {
  const read = <T>(
    at: At,
    work: (trx: Scoped, now: Date) => Promise<T>,
    as: "staff" | "numbers" = "staff",
  ): Promise<T> =>
    withLook(database, at.who, async (trx) => {
      await mustWorkAt(trx, at.who, at.shopId, as);
      return work(trx, clock.now());
    });

  async function shopOf(trx: Scoped, now: Date, id: string): Promise<MenuShop> {
    const shop = (await loadShops(trx, now, [id])).get(id);
    if (!shop) throw new NotFound("roastery");
    return shop;
  }

  async function waitsOf(trx: Scoped, listingId: string): Promise<PlaceOnPage["waits"]> {
    const rows = await trx
      .selectFrom("page_change")
      .select(["field", "old_value", "new_value"])
      .where("listing_id", "=", listingId)
      .where("status", "=", "waiting")
      .where("already_live", "=", false)
      .orderBy("created_at")
      .execute();
    return rows.map((r) => ({
      field: r.field,
      now: String(r.old_value ?? ""),
      after: String(r.new_value ?? ""),
    }));
  }

  const pageRecord = (trx: Scoped, at: At): Promise<PageRecord> =>
    makeTx(trx, at.who, clock, secrets).places.page(at.shopId);

  return {
    days: (at: At): Promise<DaysOnPage> =>
      read(at, async (trx, now) => {
        const shop = await shopOf(trx, now, at.shopId);
        const today = localTime(now, shop.timeZone).day;
        const store = dayStore(trx, at.who, () => clock.now());
        const planned = await loadPlanned(trx, at.shopId, today);
        const rhythms = await loadRhythms(trx, at.shopId);
        const coffees = await trx
          .selectFrom("product")
          .select(["id", "name", "roast_level"])
          .where("roastery_id", "=", at.shopId)
          .where("status", "!=", "archived")
          .orderBy("sort_order")
          .execute();
        const machine = await trx
          .selectFrom("roaster_machine")
          .select("largest_batch_lb")
          .where("roastery_id", "=", at.shopId)
          .executeTakeFirst();
        const losses = coffees.map((c) => LOSS_OF_LEVEL_BPS[c.roast_level ?? "medium"]);
        return {
          rhythms,
          planned,
          shop,
          coffees: coffees.map((c) => ({ id: c.id, name: c.name })),
          off: (await store.off(at.shopId, today)).map((o) => ({
            ...o,
            skipped: datesBetween(o.from, o.until).filter((d) =>
              rhythms.some((r) => r.weekday === weekday(d)),
            ),
          })),
          seen: planned.find((r) => r.orderBy > now) ?? null,
          machine: machine
            ? {
                largestLb: Number(machine.largest_batch_lb),
                lossBps:
                  losses.length > 0
                    ? Math.round(losses.reduce((n, l) => n + l, 0) / losses.length)
                    : LOSS_OF_LEVEL_BPS.medium,
              }
            : null,
        };
      }),

    place: (at: At): Promise<PlaceOnPage> =>
      read(at, async (trx, now) => {
        const page = await pageRecord(trx, at);
        const r = await trx
          .selectFrom("roastery")
          .select(["pickup_note", "pickup_proof"])
          .where("id", "=", at.shopId)
          .executeTakeFirstOrThrow();
        const regular = await asSystem(trx, () =>
          trx
            .selectFrom("subscription")
            .select(["fulfillment", (e) => e.fn.countAll<string>().as("n")])
            .where("roastery_id", "=", at.shopId)
            .where("status", "=", "active")
            .groupBy("fulfillment")
            .execute(),
        );
        const by = (get: "pickup" | "shipping") => Number(regular.find((x) => x.fulfillment === get)?.n ?? 0);
        return {
          shop: await shopOf(trx, now, at.shopId),
          note: r.pickup_note,
          proof: r.pickup_proof,
          waits: await waitsOf(trx, page.listingId),
          regular: { pickup: by("pickup"), shipping: by("shipping") },
        };
      }),

    page: (at: At) =>
      read(at, async (trx, now) => {
        const page = await pageRecord(trx, at);
        const shop = await shopOf(trx, now, at.shopId);
        const r = await trx
          .selectFrom("roastery as r")
          .innerJoin("listing as l", "l.roastery_id", "r.id")
          .select(["r.story", "l.instagram", "l.website_url", "l.price_low_cents", "l.price_high_cents"])
          .where("r.id", "=", at.shopId)
          .executeTakeFirstOrThrow();
        const photos = await trx
          .selectFrom("listing_photo")
          .select(["id", "url"])
          .where("listing_id", "=", page.listingId)
          .orderBy("sort_order")
          .execute();
        const today = localTime(now, shop.timeZone).day;
        const freeFrom = page.claimedAt
          ? new Date(page.claimedAt.getTime() + page.protectedDays * 86_400_000)
          : null;
        return {
          page,
          shop,
          story: r.story,
          instagram: r.instagram,
          website: r.website_url,
          prices:
            r.price_low_cents !== null && r.price_high_cents !== null
              ? { from: r.price_low_cents, until: r.price_high_cents }
              : null,
          photos,
          waits: await waitsOf(trx, page.listingId),
          protectedUntil: freeFrom && now < freeFrom ? localTime(freeFrom, shop.timeZone).day : null,
          confirmedOn: page.claimedAt && localTime(page.claimedAt, shop.timeZone).day,
          seen: await seenLastMonth(trx, page.listingId, today, shop.timeZone),
        };
      }),

    /** The short address, and what came through it. */
    links: (at: At) =>
      read(at, async (trx) => {
        const page = await pageRecord(trx, at);
        const suggestion = page.linkName
          ? null
          : await suggestLinkName(makeTx(trx, at.who, clock, secrets), page);
        const numbers = await asSystem(trx, async () => {
          const links = await trx
            .selectFrom("customer_roastery_link")
            .select(["source", (e) => e.fn.countAll<string>().as("n")])
            .where("roastery_id", "=", at.shopId)
            .groupBy("source")
            .execute();
          const orders = await trx
            .selectFrom("orders")
            .select((e) => e.fn.countAll<string>().as("n"))
            .where("roastery_id", "=", at.shopId)
            .where("acquisition", "=", "roastery")
            .where("status", "not in", ["draft", "cancelled", "refunded"])
            .where("is_test", "=", false)
            .executeTakeFirst();
          const followers = await trx
            .selectFrom("roastery_follow")
            .select((e) => e.fn.countAll<string>().as("n"))
            .where("roastery_id", "=", at.shopId)
            .executeTakeFirst();
          const byEmail = await trx
            .selectFrom("email_follow")
            .select((e) => e.fn.countAll<string>().as("n"))
            .where("roastery_id", "=", at.shopId)
            .executeTakeFirst();
          const of = (...sources: string[]) =>
            links.filter((l) => sources.includes(l.source)).reduce((n, l) => n + Number(l.n), 0);
          return {
            scans: of("roastery_qr", "roastery_link"),
            ownCustomers: of("roastery_list"),
            orders: Number(orders?.n ?? 0),
            followers: Number(followers?.n ?? 0) + Number(byEmail?.n ?? 0),
          };
        });
        return { linkName: page.linkName, suggestion, ...numbers };
      }),

    /** What stands under each line of the menu on a phone (Web 9.5). */
    menu: (at: At) =>
      read(
        at,
        async (trx, now) => {
          const shop = await shopOf(trx, now, at.shopId);
          const published = await trx
            .selectFrom("product")
            .select((e) => e.fn.countAll<string>().as("n"))
            .where("roastery_id", "=", at.shopId)
            .where("status", "=", "published")
            .executeTakeFirstOrThrow();
          const since = new Date(now.getTime() - 30 * 86_400_000);
          const { scans, team } = await asSystem(trx, async () => ({
            scans: await trx
              .selectFrom("customer_roastery_link")
              .select((e) => e.fn.countAll<string>().as("n"))
              .where("roastery_id", "=", at.shopId)
              .where("source", "in", ["roastery_qr", "roastery_link"])
              .where("first_touch_at", ">", since)
              .executeTakeFirstOrThrow(),
            team: await trx
              .selectFrom("roastery_member")
              .select((e) => e.fn.countAll<string>().as("n"))
              .where("roastery_id", "=", at.shopId)
              .where("role", "!=", "device")
              .executeTakeFirstOrThrow(),
          }));
          return {
            coffees: Number(published.n),
            roastDays: [...new Set((await loadRhythms(trx, at.shopId)).map((r) => r.weekday))],
            pickup: shop.pickup,
            ships: shop.ships,
            scans: Number(scans.n),
            team: Number(team.n),
          };
        },
        // Whoever does the taxes, and one of us whom the owner lets look.
        at.role === "accountant" ? "numbers" : "staff",
      ),

    machine: (at: At) =>
      read(at, async (trx) => {
        const m = await trx
          .selectFrom("roaster_machine")
          .selectAll()
          .where("roastery_id", "=", at.shopId)
          .executeTakeFirst();
        const coffees = await trx
          .selectFrom("product")
          .select(["id", "name", "roast_level"])
          .where("roastery_id", "=", at.shopId)
          .where("status", "!=", "archived")
          .where("kind", "=", "coffee")
          .orderBy("sort_order")
          .execute();
        const losses = await trx
          .selectFrom("coffee_loss")
          .select(["product_id", "loss_bps", "comes_from"])
          .where("roastery_id", "=", at.shopId)
          .execute();
        const batches = await trx
          .selectFrom("roast_batch")
          .select(["product_id", (e) => e.fn.countAll<string>().as("n")])
          .where("roastery_id", "=", at.shopId)
          .groupBy("product_id")
          .execute();
        return {
          name: m?.name ?? null,
          largestLb: m ? Number(m.largest_batch_lb) : null,
          smallestLb: m ? Number(m.smallest_batch_lb) : null,
          anHour: m ? Number(m.batches_an_hour) : null,
          aDay: m?.batches_a_day ?? null,
          losses: coffees.map((c) => {
            const known = losses.find((l) => l.product_id === c.id);
            return {
              coffee: c.name,
              lossBps: known?.loss_bps ?? LOSS_OF_LEVEL_BPS[c.roast_level ?? "medium"],
              from: known?.comes_from ?? ("usual" as const),
              batches: Number(batches.find((b) => b.product_id === c.id)?.n ?? 0),
            };
          }),
        };
      }),
  };
}

function datesBetween(from: PlainDate, until: PlainDate): PlainDate[] {
  const days: PlainDate[] = [];
  for (let d = from; d <= until && days.length < 400; d = addDays(d, 1)) days.push(d);
  return days;
}
