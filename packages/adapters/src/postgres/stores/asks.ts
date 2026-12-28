import { type Asks, NotFound, type StopLink } from "@eightblocks/core";
import type { Scoped } from "../actor";
import { asSystem } from "../roles";

/** What visitors ask for. All of it is written by us for them, because a visitor may read nothing back. */
export function askStore(trx: Scoped): Asks {
  const listingBy = async (slug: string) => {
    const l = await trx
      .selectFrom("listing")
      .select(["id", "market_id"])
      .where("slug", "=", slug)
      .where("status", "not in", ["draft", "prepared", "removed"])
      .executeTakeFirst();
    if (!l) throw new NotFound("listing");
    return l;
  };
  const shopBy = async (slugOrLink: string) => {
    const r = await trx
      .selectFrom("roastery")
      .select("id")
      .where((e) => e.or([e("slug", "=", slugOrLink), e("link_name", "=", slugOrLink)]))
      .where("status", "in", ["active", "paused"])
      .executeTakeFirst();
    if (!r) throw new NotFound("roastery");
    return r.id;
  };
  const inWords = (link: StopLink) =>
    trx
      .selectFrom("email_off")
      .select("topic")
      .where("email_hash", "=", link.emailHash)
      .where((e) =>
        e.or([
          e("topic", "=", "everything"),
          e.and([
            e("topic", "=", link.topic),
            link.roasteryId === null
              ? e("roastery_id", "is", null)
              : e.or([e("roastery_id", "is", null), e("roastery_id", "=", link.roasteryId)]),
          ]),
        ]),
      );

  return {
    waitFor: (email, wish, at) =>
      asSystem(trx, async () => {
        if (wish.about === "listing_opens") {
          const listing = await listingBy(wish.listing);
          const before = await trx
            .selectFrom("notify_request")
            .select("id")
            .where("listing_id", "=", listing.id)
            .where("email", "=", email)
            .where("notified_at", "is", null)
            .executeTakeFirst();
          if (before) return false;
          await trx
            .insertInto("notify_request")
            .values({ listing_id: listing.id, email, created_at: at })
            .execute();
          return true;
        }
        const market =
          "market" in wish
            ? await trx
                .selectFrom("market")
                .select("id")
                .where("slug", "=", wish.market)
                // Before the first city opens, people already ask to hear when.
                .where((e) => e.or([e("status", "!=", "planned"), e("announced_at", "is not", null)]))
                .executeTakeFirst()
            : null;
        if (market === undefined) throw new NotFound("market");
        const done = await trx
          .insertInto("waitlist")
          .values({
            kind: wish.about,
            market_id: market?.id ?? null,
            product_id: wish.about === "product_back" ? wish.productId : null,
            roastery_id: wish.about === "roastery_back" ? wish.roasteryId : null,
            query: "words" in wish ? wish.words.toLowerCase() : null,
            email,
            created_at: at,
          })
          .onConflict((c) => c.doNothing())
          .executeTakeFirst();
        return done.numInsertedOrUpdatedRows === 1n;
      }),

    followByEmail: (shop, email, at) =>
      asSystem(trx, async () => {
        await trx
          .insertInto("email_follow")
          .values({ roastery_id: await shopBy(shop), email, created_at: at })
          .onConflict((c) => c.doNothing())
          .execute();
      }),

    follow: async (userId, shop, on, at) => {
      const roasteryId = await asSystem(trx, () => shopBy(shop));
      if (on) {
        await trx
          .insertInto("roastery_follow")
          .values({ user_id: userId, roastery_id: roasteryId, created_at: at })
          .onConflict((c) => c.doNothing())
          .execute();
      } else {
        await trx
          .deleteFrom("roastery_follow")
          .where("user_id", "=", userId)
          .where("roastery_id", "=", roasteryId)
          .execute();
      }
    },

    hearAbout: async (userId, shop, about) => {
      const roasteryId = await asSystem(trx, () => shopBy(shop));
      const { numUpdatedRows } = await trx
        .updateTable("roastery_follow")
        .set({ roast_days: about.roastDays, new_coffee: about.newCoffee })
        .where("user_id", "=", userId)
        .where("roastery_id", "=", roasteryId)
        .executeTakeFirst();
      return numUpdatedRows === 1n;
    },

    addConcern: (concern, at) =>
      asSystem(trx, async () => {
        const shop = await trx
          .selectFrom("roastery")
          .select("id")
          .where("id", "=", concern.roasteryId)
          .executeTakeFirst();
        if (!shop) throw new NotFound("roastery");
        await trx
          .insertInto("concern_report")
          .values({
            roastery_id: shop.id,
            kind: concern.kind,
            body: concern.body,
            email: concern.email,
            created_at: at,
          })
          .execute();
      }),

    addListingReport: (listing, report, at) =>
      asSystem(trx, async () => {
        const { id } = await listingBy(listing);
        await trx
          .insertInto("listing_report")
          .values({
            listing_id: id,
            kind: report.kind,
            body: report.body,
            email: report.email,
            created_at: at,
          })
          .execute();
      }),

    seeListing: (listing, kind, visitor, at) =>
      asSystem(trx, async () => {
        const l = await listingBy(listing);
        await trx
          .insertInto("listing_event")
          .values({
            listing_id: l.id,
            market_id: l.market_id,
            kind,
            visitor_key: visitor,
            occurred_at: at,
          })
          .execute();
      }),

    shopName: (roasteryId) =>
      asSystem(trx, async () => {
        const r = await trx
          .selectFrom("roastery")
          .select("name")
          .where("id", "=", roasteryId)
          .executeTakeFirst();
        return r?.name ?? null;
      }),

    isStopped: (link) => asSystem(trx, async () => (await inWords(link).executeTakeFirst()) !== undefined),

    stop: (link, at) =>
      asSystem(trx, async () => {
        await trx
          .insertInto("email_off")
          .values({
            email_hash: link.emailHash,
            topic: link.topic,
            roastery_id: link.roasteryId,
            off_at: at,
          })
          .onConflict((c) => c.doNothing())
          .execute();
      }),

    startAgain: (link) =>
      asSystem(trx, async () => {
        await trx
          .deleteFrom("email_off")
          .where("email_hash", "=", link.emailHash)
          .where((e) =>
            e.or([
              e("topic", "=", "everything"),
              e.and([
                e("topic", "=", link.topic),
                link.roasteryId === null
                  ? e("roastery_id", "is", null)
                  : e("roastery_id", "=", link.roasteryId),
              ]),
            ]),
          )
          .execute();
      }),

    whoWaitsFor: (what) =>
      asSystem(trx, async () => {
        let query = trx
          .selectFrom("waitlist")
          .select(["id", "email"])
          .where("kind", "=", what.about)
          .where("notified_at", "is", null);
        query =
          what.about === "roastery_back"
            ? query.where("roastery_id", "=", what.roasteryId)
            : query.where("product_id", "=", what.productId);
        return query.execute();
      }),
  };
}
