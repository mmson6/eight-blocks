import {
  type ChangeWish,
  cents,
  type ListingFacts,
  type ListingStatus,
  NotFound,
  type OurListing,
  type OurListings,
} from "@eightblocks/core";
import { sql } from "kysely";
import type { Scoped } from "../actor";
import { listingHours } from "../menu";
import { asSystem } from "../roles";
import { slugOf } from "../slug";
import { clockTime } from "./days";
import { tellScreensOfShop } from "./lock-screens";

// The desk behind the directory (Web 10.9 to 10.12). Only for us: a draft, what was taken down, an address that no page
// shows, and what we noted for ourselves.

type Point = { readonly lat: number; readonly lng: number };

/** "@bluedoor", or the whole address of the page: the name is enough. */
const instagramName = (text: string | null): string | null =>
  text
    ?.replace(/^.*instagram\.com\//i, "")
    .replace(/[/?].*$/, "")
    .replace(/^@/, "")
    .trim() || null;

export function ourListingStore(trx: Scoped): OurListings {
  /** What the post office says about a ZIP code: its town, its state, its middle, and our part of the city. */
  const placeOf = async (postalCode: string | null) =>
    postalCode
      ? await trx
          .selectFrom("postal_area")
          .select(["city", "region", "lat", "lng", "neighborhood_id"])
          .where("postal_code", "=", postalCode.slice(0, 5))
          .executeTakeFirst()
      : undefined;
  /** Two cities may each have a "Downtown". */
  const areaId = async (slug: string | null, marketId: string): Promise<string | null> => {
    if (!slug) return null;
    const area = await trx
      .selectFrom("neighborhood")
      .select("id")
      .where("slug", "=", slug)
      .where("market_id", "=", marketId)
      .executeTakeFirst();
    if (!area) throw new NotFound("area");
    return area.id;
  };
  const columnsOf = (f: ListingFacts) => ({
    name: f.name.trim(),
    street: f.street?.trim() || null,
    postal_code: f.postalCode,
    phone: f.phone,
    website_url: f.website,
    instagram: instagramName(f.instagram),
    contact_email: f.contactEmail?.trim().toLowerCase() || null,
    hours:
      f.hours.length > 0
        ? JSON.stringify(
            f.hours.map((h) => ({
              weekday: h.weekday,
              opens: clockTime(h.opens),
              closes: clockTime(h.closes),
            })),
          )
        : null,
    price_low_cents: f.prices?.from ?? null,
    price_high_cents: f.prices?.until ?? null,
    free_shipping_threshold_cents: f.freeShippingFrom,
    sells_online: f.sellsOnline,
    pickup_offered: f.pickup,
    roast_note: f.roastNote?.trim() || null,
    source_note: f.sourceNote?.trim() || null,
    our_note: f.ourNote?.trim() || null,
  });
  const freeSlug = async (name: string, town: string | null): Promise<string> => {
    const wish = slugOf(name, "roastery");
    const taken = new Set(
      (
        await trx
          .selectFrom("listing")
          .select("slug")
          .where((e) => e.or([e("slug", "=", wish), e("slug", "like", `${wish}-%`)]))
          .execute()
      ).map((l) => l.slug),
    );
    if (!taken.has(wish)) return wish;
    const withTown = `${wish}-${slugOf(town ?? "", "town")}`;
    if (town && !taken.has(withTown)) return withTown;
    for (let n = 2; ; n++) if (!taken.has(`${wish}-${n}`)) return `${wish}-${n}`;
  };

  return {
    get: (slug) =>
      asSystem(trx, async () => {
        const l = await trx
          .selectFrom("listing as l")
          .leftJoin("roastery as r", "r.id", "l.roastery_id")
          .leftJoin("neighborhood as n", "n.id", "l.neighborhood_id")
          .selectAll("l")
          .select(["r.status as shop", "n.slug as area"])
          .select((e) =>
            e
              .exists(
                e
                  .selectFrom("listing_claim as c")
                  .select("c.id")
                  .whereRef("c.listing_id", "=", "l.id")
                  .where("c.status", "in", ["pending", "waiting_owner"]),
              )
              .as("claimed"),
          )
          .where("l.slug", "=", slug)
          .forNoKeyUpdate("l")
          .executeTakeFirst();
        if (!l) return null;
        return {
          id: l.id,
          slug: l.slug,
          status: l.status as ListingStatus,
          hasOwner: l.shop !== null && l.shop !== "offboarded",
          hasLeft: l.shop === "offboarded",
          isClaimed: Boolean(l.claimed),
          name: l.name,
          street: l.street,
          town: l.city,
          region: l.region,
          postalCode: l.postal_code,
          area: l.area,
          phone: l.phone,
          website: l.website_url,
          instagram: l.instagram,
          contactEmail: l.contact_email,
          hours: listingHours(l.hours),
          prices:
            l.price_low_cents === null
              ? null
              : { from: cents(l.price_low_cents), until: cents(l.price_high_cents ?? l.price_low_cents) },
          freeShippingFrom:
            l.free_shipping_threshold_cents === null ? null : cents(l.free_shipping_threshold_cents),
          sellsOnline: l.sells_online,
          pickup: l.pickup_offered,
          roastNote: l.roast_note,
          sourceNote: l.source_note,
          ourNote: l.our_note,
        } satisfies OurListing;
      }),

    add: ({ facts, status, at, checkedOn, now }) =>
      asSystem(trx, async () => {
        const place = await placeOf(facts.postalCode);
        const point: Point | undefined = at ?? place;
        // The city whose middle is closest. With one city it is that one.
        const market = await trx
          .selectFrom("market")
          .select(["id", "center_region"])
          .orderBy(
            point
              ? sql`(center_lat - ${point.lat}) ^ 2 + ((center_lng - ${point.lng}) * 0.75) ^ 2`
              : sql`created_at`,
          )
          .limit(1)
          .executeTakeFirstOrThrow();
        const town = facts.town?.trim() || place?.city || null;
        return trx
          .insertInto("listing")
          .values({
            ...columnsOf(facts),
            slug: await freeSlug(facts.name, town),
            status,
            market_id: market.id,
            city: town,
            region: place?.region ?? market.center_region ?? "",
            lat: point?.lat ?? null,
            lng: point?.lng ?? null,
            neighborhood_id: (await areaId(facts.area, market.id)) ?? place?.neighborhood_id ?? null,
            verified_on: checkedOn,
            verified_by: checkedOn ? "desk" : null,
            created_at: now,
            updated_at: now,
          })
          .returning(["id", "slug"])
          .executeTakeFirstOrThrow();
      }),

    save: (id, { facts, at, checkedOn, now }) =>
      asSystem(trx, async () => {
        const place = await placeOf(facts.postalCode);
        const point: Point | undefined | null = at ?? place;
        const { market_id: marketId } = await trx
          .selectFrom("listing")
          .select("market_id")
          .where("id", "=", id)
          .executeTakeFirstOrThrow();
        await trx
          .updateTable("listing")
          .set({
            ...columnsOf(facts),
            city: facts.town?.trim() || place?.city || null,
            ...(place ? { region: place.region } : {}),
            ...(at === undefined ? {} : { lat: point?.lat ?? null, lng: point?.lng ?? null }),
            neighborhood_id: (await areaId(facts.area, marketId)) ?? place?.neighborhood_id ?? null,
            ...(checkedOn
              ? {
                  verified_on: checkedOn,
                  verified_by: "desk" as const,
                  status: sql<"public_info">`case when status = 'draft' then 'public_info' else status end`,
                }
              : {}),
            updated_at: now,
          })
          .where("id", "=", id)
          .execute();
      }),

    setPoint: (id, at) =>
      asSystem(trx, async () => {
        await trx.updateTable("listing").set({ lat: at.lat, lng: at.lng }).where("id", "=", id).execute();
      }),

    remove: (id, { because, by, now }) =>
      asSystem(trx, async () => {
        await trx
          .updateTable("listing")
          .set({
            status: "removed",
            removed_at: now,
            removed_by: by,
            removed_because: because.slice(0, 500),
            updated_at: now,
          })
          .where("id", "=", id)
          .execute();
      }),

    putBack: (id, now) =>
      asSystem(trx, async () => {
        await trx
          .updateTable("listing")
          .set({
            // Nobody has looked at it for a while. It is public again when somebody has.
            status: sql<"draft">`case when roastery_id is null then 'draft' else 'public_info' end`,
            removed_at: null,
            removed_by: null,
            removed_because: null,
            verified_on: null,
            verified_by: null,
            updated_at: now,
          })
          .where("id", "=", id)
          .execute();
      }),

    known: () =>
      asSystem(trx, async () =>
        (
          await trx
            .selectFrom("listing")
            .select(["slug", "name", "website_url", "status"])
            // What we type in for a page is a copy of it, and no second roastery.
            .where("status", "!=", "prepared")
            .orderBy("created_at")
            .orderBy("slug")
            .execute()
        ).map((l) => ({
          slug: l.slug,
          name: l.name,
          website: l.website_url,
          status: l.status as ListingStatus,
        })),
      ),

    settleReports: (id, { by, outcome, now }) =>
      asSystem(trx, async () => {
        const rows = await trx
          .updateTable("listing_report")
          .set({ handled_at: now, handled_by: by, outcome })
          .where("listing_id", "=", id)
          .where("handled_at", "is", null)
          .returning(["kind", "email"])
          .execute();
        return rows.flatMap((r) => (r.kind === "remove_my_page" && r.email ? [r.email] : []));
      }),

    addPhoto: (id, { key, source, note, now }) =>
      asSystem(trx, async () => {
        await sql`
          insert into listing_photo (listing_id, url, source, license_note, sort_order, created_at)
          select ${id}::uuid, ${key}, ${source}, ${note}, coalesce(max(sort_order), 0) + 1, ${now}
          from listing_photo where listing_id = ${id}::uuid`.execute(trx);
      }),

    removePhoto: (id, photoId) =>
      asSystem(trx, async () => {
        const gone = await trx
          .deleteFrom("listing_photo")
          .where("listing_id", "=", id)
          .where("id", "=", photoId)
          .returning("url")
          .executeTakeFirst();
        return gone?.url ?? null;
      }),

    countPhotos: (id) =>
      asSystem(trx, async () => {
        const { n } = await trx
          .selectFrom("listing_photo")
          .select((e) => e.fn.countAll<number>().as("n"))
          .where("listing_id", "=", id)
          .executeTakeFirstOrThrow();
        return Number(n);
      }),

    change: (id) =>
      asSystem(trx, async () => {
        const c = await trx
          .selectFrom("page_change as c")
          .innerJoin("listing as l", "l.id", "c.listing_id")
          .select([
            "c.id",
            "c.listing_id",
            "l.slug",
            "l.roastery_id",
            "c.field",
            "c.old_value",
            "c.new_value",
            "c.already_live",
          ])
          .where("c.id", "=", id)
          .where("c.status", "=", "waiting")
          .forNoKeyUpdate("c")
          .executeTakeFirst();
        return c
          ? ({
              id: c.id,
              listingId: c.listing_id,
              slug: c.slug,
              roasteryId: c.roastery_id,
              field: c.field,
              before: String(c.old_value ?? ""),
              after: String(c.new_value ?? ""),
              alreadyLive: c.already_live,
            } satisfies ChangeWish)
          : null;
      }),

    decideChange: (c, { yes, answer, write, by, now }) =>
      asSystem(trx, async () => {
        await trx
          .updateTable("page_change")
          .set({ status: yes ? "approved" : "refused", decided_at: now, decided_by: by, answer })
          // Whoever says yes to a new one has looked, also at the one that stands there unchecked.
          .where((e) =>
            yes && !c.alreadyLive
              ? e.and([
                  e("listing_id", "=", c.listingId),
                  e("field", "=", c.field),
                  e("status", "=", "waiting"),
                ])
              : e("id", "=", c.id),
          )
          .execute();
        if (!write) return;
        if (write.name !== undefined && c.roasteryId) {
          await trx
            .updateTable("roastery")
            .set({ name: write.name, updated_at: now })
            .where("id", "=", c.roasteryId)
            .execute();
        }
        const place = write.address ? await placeOf(write.address.postalCode) : undefined;
        await trx
          .updateTable("listing")
          .set({
            name: write.name,
            phone: write.phone,
            ...(write.address
              ? {
                  street: write.address.street,
                  city: write.address.town,
                  postal_code: write.address.postalCode,
                  ...(place ? { region: place.region } : {}),
                  lat: write.at?.lat ?? place?.lat ?? null,
                  lng: write.at?.lng ?? place?.lng ?? null,
                  neighborhood_id: place?.neighborhood_id ?? null,
                }
              : {}),
            updated_at: now,
          })
          .where("id", "=", c.listingId)
          .execute();
        if (c.roasteryId) await tellScreensOfShop(trx, c.roasteryId, now);
      }),

    suggestion: (id) =>
      asSystem(trx, async () => {
        const s = await trx
          .selectFrom("listing_suggestion")
          .select(["id", "name", "handled_at"])
          .where("id", "=", id)
          .forNoKeyUpdate()
          .executeTakeFirst();
        return s ? { id: s.id, name: s.name, isOpen: s.handled_at === null } : null;
      }),

    closeSuggestion: (id, { listingId, answer, by, now }) =>
      asSystem(trx, async () => {
        await trx
          .updateTable("listing_suggestion")
          .set({ handled_at: now, handled_by: by, listing_id: listingId, answer })
          .where("id", "=", id)
          .execute();
      }),

    suggestionsOf: (listingId) =>
      asSystem(trx, async () =>
        (
          await trx
            .selectFrom("listing_suggestion")
            .select("id")
            .where("listing_id", "=", listingId)
            .orderBy("created_at")
            .execute()
        ).map((s) => s.id),
      ),

    contacted: (o) =>
      asSystem(trx, async () => {
        await trx
          .insertInto("listing_contact")
          .values({
            listing_id: o.listingId,
            how: o.how,
            on_date: o.on,
            note: o.note,
            by_whom: o.by,
            created_at: o.now,
          })
          .execute();
      }),
  };
}
