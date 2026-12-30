import { type Goods, NotFound, type Places, type Who } from "@eightblocks/core";
import { sql } from "kysely";
import type { Scoped } from "../actor";
import { asSystem } from "../roles";
import { clockTime } from "./days";
import { tellScreensOfShop } from "./lock-screens";
import { mustWorkAt } from "./shops";

/** Where people pick up, what stands on the page, and the short address. */
export function placeStore(trx: Scoped, who: Who, now: () => Date): Places {
  return {
    async page(shopId) {
      const r = await trx
        .selectFrom("roastery as r")
        .innerJoin("listing as l", "l.roastery_id", "r.id")
        .innerJoin("market as m", "m.id", "r.market_id")
        .select([
          "l.id",
          "l.status as listed",
          "r.name",
          "l.street",
          "l.city",
          "l.region",
          "l.postal_code",
          "l.phone",
          "r.link_name",
          "r.status",
          "r.claimed_at",
          "m.claim_protected_days",
        ])
        .where("r.id", "=", shopId)
        .executeTakeFirst();
      if (!r) throw new NotFound("page");
      return {
        listingId: r.id,
        isPublic: r.listed !== "prepared",
        name: r.name,
        address: {
          street: r.street ?? "",
          town: r.city ?? "",
          region: r.region,
          postalCode: r.postal_code ?? "",
        },
        phone: r.phone,
        linkName: r.link_name,
        sells: r.status === "active" || r.status === "paused",
        claimedAt: r.claimed_at,
        protectedDays: r.claim_protected_days,
      };
    },

    async save(shopId, s) {
      const set = {
        ...(s.pickup === undefined ? {} : { pickup_enabled: s.pickup }),
        ...(s.note === undefined ? {} : { pickup_note: s.note || null }),
        ...(s.proof === undefined ? {} : { pickup_proof: s.proof }),
        ...(s.ships === undefined ? {} : { ships: s.ships }),
        ...(s.freeFrom === undefined ? {} : { free_shipping_threshold_cents: s.freeFrom }),
        ...(s.ringsHere === undefined ? {} : { rings_here: s.ringsHere }),
      };
      if (Object.keys(set).length > 0) {
        const done = await trx
          .updateTable("roastery")
          .set({ ...set, updated_at: now() })
          .where("id", "=", shopId)
          .executeTakeFirst();
        if (done.numUpdatedRows === 0n) throw new NotFound("roastery");
      }
      if (s.hours) {
        await trx.deleteFrom("pickup_window").where("roastery_id", "=", shopId).execute();
        if (s.hours.length > 0) {
          await trx
            .insertInto("pickup_window")
            .values(
              s.hours.map((h) => ({
                roastery_id: shopId,
                weekday: h.weekday,
                opens_local: clockTime(h.opens),
                closes_local: clockTime(h.closes),
              })),
            )
            .execute();
        }
      }
      if (s.hours || s.note !== undefined) await tellScreensOfShop(trx, shopId, now());
    },

    async savePage(shopId, s) {
      if (s.story !== undefined) {
        await trx
          .updateTable("roastery")
          .set({ story: s.story || null, updated_at: now() })
          .where("id", "=", shopId)
          .execute();
      }
      if (s.instagram !== undefined) {
        // "@bluedoor", or the whole address of the page: the name is enough.
        const name = s.instagram
          ?.replace(/^.*instagram\.com\//i, "")
          .replace(/[/?].*$/, "")
          .replace(/^@/, "");
        await trx
          .updateTable("listing")
          .set({ instagram: name || null, updated_at: now() })
          .where("roastery_id", "=", shopId)
          .execute();
      }
      if (s.website !== undefined || s.prices !== undefined) {
        const address = s.website?.trim();
        await trx
          .updateTable("listing")
          .set({
            ...(s.website === undefined
              ? {}
              : { website_url: address ? `https://${address.replace(/^https?:\/\//i, "")}` : null }),
            ...(s.prices === undefined
              ? {}
              : { price_low_cents: s.prices?.from ?? null, price_high_cents: s.prices?.until ?? null }),
            updated_at: now(),
          })
          .where("roastery_id", "=", shopId)
          .execute();
      }
    },

    async saveGuarded(page, shopId, s) {
      if (s.name !== undefined) {
        await trx
          .updateTable("roastery")
          .set({ name: s.name, updated_at: now() })
          .where("id", "=", shopId)
          .execute();
      }
      await trx
        .updateTable("listing")
        .set({
          ...(s.name === undefined ? {} : { name: s.name }),
          ...(s.phone === undefined ? {} : { phone: s.phone }),
          ...(s.address
            ? { street: s.address.street, city: s.address.town, postal_code: s.address.postalCode }
            : {}),
          updated_at: now(),
        })
        .where("id", "=", page.listingId)
        .execute();
      if (!s.address) return;
      const { address, at } = s;
      await mustWorkAt(trx, who, shopId, "manager");
      // The point on the map and the area are ours to say. Without an answer the middle of the ZIP code stands.
      await asSystem(trx, async () => {
        const area = await trx
          .selectFrom("postal_area")
          .select(["lat", "lng", "neighborhood_id"])
          .where("postal_code", "=", address.postalCode.slice(0, 5))
          .executeTakeFirst();
        await trx
          .updateTable("listing")
          .set({
            lat: at?.lat ?? area?.lat ?? null,
            lng: at?.lng ?? area?.lng ?? null,
            neighborhood_id: area?.neighborhood_id ?? null,
          })
          .where("id", "=", page.listingId)
          .execute();
      });
      await tellScreensOfShop(trx, shopId, now());
    },

    async askGuarded(page, field, before, after, by) {
      // What waited before is not wanted anymore.
      await asSystem(trx, () =>
        trx
          .deleteFrom("page_change")
          .where("listing_id", "=", page.listingId)
          .where("field", "=", field)
          .where("status", "=", "waiting")
          .execute(),
      );
      if (before === after) return;
      await trx
        .insertInto("page_change")
        .values({
          listing_id: page.listingId,
          field,
          old_value: JSON.stringify(before),
          new_value: JSON.stringify(after),
          asked_by: by,
        })
        .execute();
    },

    async setPhotos(listingId, photos) {
      const before = await trx
        .selectFrom("listing_photo")
        .select(["id", "url"])
        .where("listing_id", "=", listingId)
        .execute();
      const kept = new Set(photos.flatMap((p) => ("id" in p ? [p.id] : [])));
      for (const keep of kept) if (!before.some((b) => b.id === keep)) throw new NotFound("picture");
      const gone = before.filter((b) => !kept.has(b.id));
      if (gone.length > 0) {
        await trx
          .deleteFrom("listing_photo")
          .where(
            "id",
            "in",
            gone.map((g) => g.id),
          )
          .execute();
      }
      for (const [i, p] of photos.entries()) {
        if ("id" in p) {
          await trx.updateTable("listing_photo").set({ sort_order: i }).where("id", "=", p.id).execute();
        } else {
          await trx
            .insertInto("listing_photo")
            .values({ listing_id: listingId, url: p.key, source: "roastery_upload", sort_order: i })
            .execute();
        }
      }
      return gone.map((g) => g.url).filter((url) => !/^https?:/.test(url));
    },

    linkNameIsFree: (name) =>
      asSystem(trx, async () => {
        const { rows } = await sql<{ taken: boolean }>`
          select exists (select 1 from roastery where link_name = ${name})
              or exists (select 1 from market where slug = ${name}) as taken`.execute(trx);
        return rows[0]?.taken === false;
      }),

    async setLinkName(shopId, name) {
      await mustWorkAt(trx, who, shopId, "manager");
      await asSystem(trx, () =>
        trx
          .updateTable("roastery")
          .set({ link_name: name })
          .where("id", "=", shopId)
          .where("link_name", "is", null)
          .execute(),
      );
    },

    async addOwnCustomers(shopId, emails) {
      await mustWorkAt(trx, who, shopId, "manager");
      return asSystem(trx, async () => {
        let added = 0;
        for (let i = 0; i < emails.length; i += 2000) {
          const some = emails.slice(i, i + 2000);
          // Whoever we brought to them first stays ours, and whoever is theirs already stays theirs.
          const { rows } = await sql<{ n: number }>`
            with asked as (select distinct unnest(${some}::text[])::citext as email),
            made as (
              insert into customer_roastery_link (roastery_id, user_id, email, source, first_touch_at)
              select ${shopId}, u.id, case when u.id is null then a.email end, 'roastery_list', ${now()}
              from asked a left join auth_user u on u.email = a.email::text
              where not exists (
                select 1 from customer_roastery_link l
                where l.roastery_id = ${shopId}
                  and (l.email = a.email or (u.id is not null and l.user_id = u.id)))
              on conflict do nothing returning 1)
            select count(*)::int as n from made`.execute(trx);
          added += rows[0]?.n ?? 0;
        }
        return added;
      });
    },
  };
}

/** Things that are shown here and paid at the counter. */
export function goodStore(trx: Scoped): Goods {
  return {
    async save(shopId, g) {
      const set = {
        name: g.name.trim(),
        price_cents: g.price,
        is_from: g.from,
        shown: g.shown,
        ...(g.photo === undefined ? {} : { photo_key: g.photo }),
      };
      if (g.id) {
        const done = await trx
          .updateTable("counter_item")
          .set(set)
          .where("id", "=", g.id)
          .where("roastery_id", "=", shopId)
          .executeTakeFirst();
        if (done.numUpdatedRows === 0n) throw new NotFound("good");
        return g.id;
      }
      const last = await trx
        .selectFrom("counter_item")
        .select((e) => e.fn.max("sort_order").as("n"))
        .where("roastery_id", "=", shopId)
        .executeTakeFirst();
      const row = await trx
        .insertInto("counter_item")
        .values({ roastery_id: shopId, ...set, sort_order: Number(last?.n ?? 0) + 1 })
        .returning("id")
        .executeTakeFirstOrThrow();
      return row.id;
    },

    async delete(shopId, id) {
      const done = await trx
        .deleteFrom("counter_item")
        .where("id", "=", id)
        .where("roastery_id", "=", shopId)
        .executeTakeFirst();
      return done.numDeletedRows > 0n;
    },

    async wish(shopId, feature, note, by) {
      await trx
        .deleteFrom("feature_interest")
        .where("roastery_id", "=", shopId)
        .where("feature", "=", feature)
        .execute();
      await trx
        .insertInto("feature_interest")
        .values({ roastery_id: shopId, feature, note, asked_by: by })
        .execute();
    },
  };
}
