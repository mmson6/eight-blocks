import { NotFound, type PreparedRecord, type PreparedShops, plainDate, type Who } from "@eightblocks/core";
import { sql } from "kysely";
import type { Scoped } from "../actor";
import { asSystem } from "../roles";
import { hoursOf } from "./claims";
import { mustWorkAt } from "./shops";

/** What stands on a page, and goes from the public one to our copy and back again. */
const FACTS = [
  "name",
  "street",
  "city",
  "region",
  "postal_code",
  "lat",
  "lng",
  "neighborhood_id",
  "phone",
  "website_url",
  "instagram",
  "price_low_cents",
  "price_high_cents",
] as const;

/** Shops that we type in after a visit (Web 10.23, 6.20). */
export function preparedStore(trx: Scoped, who: Who): PreparedShops {
  const read = async (where: ReturnType<typeof sql>): Promise<PreparedRecord | null> => {
    const { rows } = await sql<{
      id: string;
      slug: string;
      name: string;
      timezone: string;
      listing_id: string;
      prepared_by: string;
      visited_on: string;
      sent_to: string | null;
      person_name: string | null;
      message: string | null;
      sent_at: Date | null;
      opened_at: Date | null;
      finished_at: Date | null;
    }>`
      select r.id, r.slug, r.name, r.timezone, p.listing_id, p.prepared_by, p.visited_on::text, p.sent_to::text,
             p.person_name, p.message, p.sent_at, p.opened_at, p.finished_at
      from prepared_shop p join roastery r on r.id = p.roastery_id
      where ${where} for no key update of p`.execute(trx);
    const p = rows[0];
    return p
      ? {
          shopId: p.id,
          slug: p.slug,
          name: p.name,
          timeZone: p.timezone,
          listingId: p.listing_id,
          by: p.prepared_by,
          visitedOn: plainDate(p.visited_on),
          to: p.sent_to,
          personName: p.person_name,
          message: p.message,
          sentAt: p.sent_at,
          openedAt: p.opened_at,
          finishedAt: p.finished_at,
        }
      : null;
  };
  const photosOf = async (listingId: string): Promise<string[]> => {
    const gone = await trx
      .deleteFrom("listing_photo")
      .where("listing_id", "=", listingId)
      .returning("url")
      .execute();
    return gone.map((g) => g.url).filter((url) => !/^https?:/.test(url));
  };

  return {
    get: (shopId) => asSystem(trx, () => read(sql`p.roastery_id = ${shopId}::uuid`)),
    ofPage: (listingId) =>
      asSystem(trx, () => read(sql`p.listing_id = ${listingId}::uuid and p.finished_at is null`)),

    begin: ({ listingId, by, visitedOn, at }) =>
      asSystem(trx, async () => {
        const page = await trx
          .selectFrom("listing as l")
          .innerJoin("market as m", "m.id", "l.market_id")
          .selectAll("l")
          .select("m.timezone")
          .where("l.id", "=", listingId)
          .executeTakeFirstOrThrow();
        const shop = await trx
          .insertInto("roastery")
          .values({
            slug: page.slug,
            name: page.name,
            status: "onboarding",
            market_id: page.market_id,
            timezone: page.timezone,
            pickup_enabled: false,
            ships: false,
            created_at: at,
          })
          .returning("id")
          .executeTakeFirstOrThrow();
        await trx
          .insertInto("listing")
          .values({
            ...Object.fromEntries(FACTS.map((f) => [f, page[f]])),
            name: page.name,
            region: page.region,
            slug: `${page.slug.slice(0, 60)}-typed-${shop.id.slice(0, 8)}`,
            status: "prepared",
            market_id: page.market_id,
            roastery_id: shop.id,
            created_at: at,
            updated_at: at,
          })
          .execute();
        await trx
          .insertInto("prepared_shop")
          .values({
            roastery_id: shop.id,
            listing_id: listingId,
            prepared_by: by,
            visited_on: visitedOn,
            created_at: at,
          })
          .execute();
        await hoursOf(trx, shop.id, listingId);
        return { slug: page.slug };
      }),

    address: (shopId, o) =>
      asSystem(trx, async () => {
        await trx
          .updateTable("prepared_shop")
          .set({
            sent_to: o.to?.trim().toLowerCase() || null,
            person_name: o.personName?.trim() || null,
            message: o.message?.trim() || null,
          })
          .where("roastery_id", "=", shopId)
          .execute();
      }),

    sent: (shopId, at) =>
      asSystem(trx, async () => {
        const { sends } = await trx
          .updateTable("prepared_shop")
          .set((e) => ({ sent_at: at, sends: e("sends", "+", 1) }))
          .where("roastery_id", "=", shopId)
          .returning("sends")
          .executeTakeFirstOrThrow();
        return sends;
      }),

    take: (shopId, userId, at) =>
      asSystem(trx, async () => {
        await trx
          .insertInto("roastery_member")
          .values({ roastery_id: shopId, user_id: userId, role: "owner", created_at: at })
          .onConflict((c) => c.columns(["roastery_id", "user_id"]).doUpdateSet({ role: "owner" }))
          .execute();
        await trx.updateTable("roastery").set({ claimed_by: userId }).where("id", "=", shopId).execute();
        await trx
          .updateTable("prepared_shop")
          .set({ opened_at: at })
          .where("roastery_id", "=", shopId)
          .execute();
      }),

    async mark(shopId, line) {
      await mustWorkAt(trx, who, shopId, "owner");
      await asSystem(trx, async () => {
        const done = await trx
          .updateTable("prepared_shop")
          .set({ checked: sql`checked || jsonb_build_object(${line}::text, 'right')` })
          .where("roastery_id", "=", shopId)
          .executeTakeFirst();
        if (done.numUpdatedRows === 0n) throw new NotFound("prepared shop");
      });
    },

    async publish(shopId, { sells, at }) {
      await mustWorkAt(trx, who, shopId, sells ? "manager" : "owner");
      return asSystem(trx, async () => {
        const typed = await trx
          .selectFrom("listing")
          .selectAll()
          .where("roastery_id", "=", shopId)
          .where("status", "=", "prepared")
          .forNoKeyUpdate()
          .executeTakeFirstOrThrow();
        const { listing_id: pageId } = await trx
          .updateTable("prepared_shop")
          .set({ finished_at: at })
          .where("roastery_id", "=", shopId)
          .returning("listing_id")
          .executeTakeFirstOrThrow();
        const { n } = await trx
          .selectFrom("listing_photo")
          .select((e) => e.fn.countAll<string>().as("n"))
          .where("listing_id", "=", typed.id)
          .executeTakeFirstOrThrow();
        // The pictures of the visit take the place of what we had before. Without any the old ones stay.
        const gone = Number(n) > 0 ? await photosOf(pageId) : [];
        await trx
          .updateTable("listing_photo")
          .set({ listing_id: pageId })
          .where("listing_id", "=", typed.id)
          .execute();
        await trx.deleteFrom("listing").where("id", "=", typed.id).execute();
        await trx
          .updateTable("listing")
          .set({
            ...Object.fromEntries(FACTS.map((f) => [f, typed[f]])),
            roastery_id: shopId,
            status: "roastery_confirmed",
            verified_by: "roastery",
            verified_on: sql`${at}::date`,
            removed_at: null,
            removed_by: null,
            removed_because: null,
            updated_at: at,
          })
          .where("id", "=", pageId)
          .execute();
        // The first week of somebody new begins now, with what they have looked through themselves.
        await trx
          .updateTable("roastery")
          .set({ claimed_at: at, ...(sells ? {} : { status: "page_only" }) })
          .where("id", "=", shopId)
          .execute();
        return gone;
      });
    },

    forget: (shopId) =>
      asSystem(trx, async () => {
        const { rows } = await sql<{ key: string }>`
          select f.url as key from listing_photo f join listing l on l.id = f.listing_id
            where l.roastery_id = ${shopId}::uuid and l.status = 'prepared'
          union all select unnest(array_remove(array[f.file_key, f.cut_key], null)) from product_photo f
            join product p on p.id = f.product_id where p.roastery_id = ${shopId}::uuid
          union all select file_key from roastery_license where roastery_id = ${shopId}::uuid
          union all select photo_key from counter_item where roastery_id = ${shopId}::uuid and photo_key is not null`.execute(
          trx,
        );
        // Also pictures that were sent and never used.
        const sent = await trx
          .deleteFrom("upload")
          .where("roastery_id", "=", shopId)
          .returning("key")
          .execute();
        await trx
          .deleteFrom("listing")
          .where("roastery_id", "=", shopId)
          .where("status", "=", "prepared")
          .execute();
        await trx.deleteFrom("roastery").where("id", "=", shopId).execute();
        return [...new Set([...rows, ...sent].map((r) => r.key))].filter((key) => !/^https?:/.test(key));
      }),

    unwanted: (before) =>
      asSystem(trx, async () => {
        const rows = await trx
          .selectFrom("prepared_shop")
          .select("roastery_id")
          .where("opened_at", "is", null)
          .where("sent_at", "<=", before)
          .execute();
        return rows.map((r) => r.roastery_id);
      }),
  };
}
