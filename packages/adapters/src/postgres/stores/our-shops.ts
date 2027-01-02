import { type OurShops, plainDate } from "@eightblocks/core";
import { sql } from "kysely";
import type { Scoped } from "../actor";
import { asSystem } from "../roles";

/** What we do with a shop ourselves (Web 10.8). */
export function ourShopStore(trx: Scoped): OurShops {
  return {
    idOf: (slug) =>
      asSystem(trx, async () => {
        const r = await trx.selectFrom("roastery").select("id").where("slug", "=", slug).executeTakeFirst();
        return r?.id ?? null;
      }),

    hold: (shopId, { note, by, at }) =>
      asSystem(trx, async () => {
        await trx
          .updateTable("roastery")
          .set({ held_because: "us", held_note: note, held_by: by, held_at: at })
          .where("id", "=", shopId)
          .execute();
      }),

    dropPlansAfter: (shopId, after) =>
      asSystem(trx, async () => {
        const gone = await trx
          .deleteFrom("roastery_fee_assignment")
          .where("roastery_id", "=", shopId)
          .where("starts_at", ">=", after)
          .returning(["id", "fee_plan_id", "starts_at", "told_at"])
          .execute();
        return gone.map((r) => ({
          id: r.id,
          planId: r.fee_plan_id,
          startsAt: r.starts_at,
          toldAt: r.told_at,
        }));
      }),

    addPlan: (shopId, o) =>
      asSystem(trx, async () => {
        const row = await trx
          .insertInto("roastery_fee_assignment")
          .values({
            ...(o.id ? { id: o.id } : {}),
            roastery_id: shopId,
            fee_plan_id: o.planId,
            starts_at: o.from,
            ends_at: o.until,
            told_at: o.toldAt,
            set_by: o.by,
          })
          .returning("id")
          .executeTakeFirstOrThrow();
        return row.id;
      }),

    endPlansAt: (shopId, at, toldAt) =>
      asSystem(trx, async () => {
        await trx
          .updateTable("roastery_fee_assignment")
          .set({ ends_at: at, told_at: toldAt })
          .where("roastery_id", "=", shopId)
          .where("starts_at", "<", at)
          .where((e) => e.or([e("ends_at", "is", null), e("ends_at", ">", at)]))
          .execute();
      }),

    endWith: (shopId, { because, lastOrderOn, by, at }) =>
      asSystem(trx, async () => {
        const row = {
          given_by: by,
          given_at: at,
          last_order_on: lastOrderOn,
          remove_listing: false,
          send_files: true,
          feedback: null,
          withdrawn_at: null,
          by_us: true,
          because,
        };
        await trx
          .insertInto("roastery_notice")
          .values({ roastery_id: shopId, ...row })
          .onConflict((c) => c.column("roastery_id").doUpdateSet(row))
          .execute();
      }),

    noticeOf: (shopId) =>
      asSystem(trx, async () => {
        const n = await trx
          .selectFrom("roastery_notice as n")
          .innerJoin("roastery as r", "r.id", "n.roastery_id")
          .select(["n.by_us", "n.last_order_on", "r.accepts_orders", "r.status"])
          .where("n.roastery_id", "=", shopId)
          .where("n.withdrawn_at", "is", null)
          .executeTakeFirst();
        return n
          ? {
              byUs: n.by_us,
              lastOrderOn: plainDate(n.last_order_on),
              isOver: !n.accepts_orders || n.status === "offboarded",
            }
          : null;
      }),

    takeNoticeBack: (shopId, at) =>
      asSystem(trx, async () => {
        await trx
          .updateTable("roastery_notice")
          .set({ withdrawn_at: at })
          .where("roastery_id", "=", shopId)
          .execute();
      }),

    people: (shopId) =>
      asSystem(trx, async () => {
        const rows = await trx
          .selectFrom("roastery_member as m")
          .innerJoin("auth_user as u", "u.id", "m.user_id")
          .select("u.email")
          .where("m.roastery_id", "=", shopId)
          .where("m.role", "!=", "device")
          .orderBy("m.created_at")
          .execute();
        return rows.map((r) => r.email);
      }),

    freePage: (shopId, because, at) =>
      asSystem(trx, async () => {
        const listing = await trx
          .updateTable("listing")
          .set({
            roastery_id: null,
            // What stands on it is what they had typed. Nobody sees it, or takes it, before one of us has compared it.
            status: "draft",
            verified_on: null,
            verified_by: null,
            updated_at: at,
          })
          .where("roastery_id", "=", shopId)
          .returning("id")
          .executeTakeFirst();
        const photos = listing
          ? await trx
              .deleteFrom("listing_photo")
              .where("listing_id", "=", listing.id)
              .where("source", "=", "roastery_upload")
              .returning("url")
              .execute()
          : [];
        if (listing) {
          await trx
            .updateTable("listing_claim")
            .set({ status: "rejected", decided_note: because })
            .where("listing_id", "=", listing.id)
            .where("status", "=", "approved")
            .execute();
        }
        // The next owner gets the same address, so this one lets go of it.
        await trx
          .updateTable("roastery")
          .set({
            status: "offboarded",
            accepts_orders: false,
            link_name: null,
            left_at: at,
            slug: sql`slug || '-' || left(id::text, 8)`,
          })
          .where("id", "=", shopId)
          .execute();
        await trx.deleteFrom("roastery_member").where("roastery_id", "=", shopId).execute();
        await trx.deleteFrom("staff_invite").where("roastery_id", "=", shopId).execute();
        return photos.map((p) => p.url);
      }),

    comeBack: (shopId, at) =>
      asSystem(trx, async () => {
        const back = await trx
          .updateTable("listing")
          .set({
            status: "roastery_confirmed",
            verified_by: "roastery",
            verified_on: sql`${at}::date`,
            removed_at: null,
            removed_by: null,
            removed_because: null,
            updated_at: at,
          })
          .where("roastery_id", "=", (e) =>
            e.selectFrom("roastery").select("id").where("id", "=", shopId).where("status", "=", "offboarded"),
          )
          .executeTakeFirst();
        if (back.numUpdatedRows === 0n) return false;
        // They choose a day anew, and we look anew. The yes of the first time opens nothing.
        await trx.deleteFrom("opening_check").where("roastery_id", "=", shopId).execute();
        await trx
          .updateTable("roastery")
          .set({
            status: "page_only",
            accepts_orders: false,
            held_because: null,
            held_note: null,
            held_by: null,
            held_at: null,
          })
          .where("id", "=", shopId)
          .execute();
        await trx
          .updateTable("roastery_notice")
          .set({ withdrawn_at: at })
          .where("roastery_id", "=", shopId)
          .execute();
        return true;
      }),
  };
}
