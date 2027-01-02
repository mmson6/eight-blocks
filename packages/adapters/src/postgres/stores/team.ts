import {
  type AccessRequest,
  mayWriteAs,
  NotFound,
  type Team,
  type TeamRole,
  type Welcome,
  type Who,
} from "@eightblocks/core";
import { sql } from "kysely";
import type { Scoped } from "../actor";
import { changesNothing } from "../changes";
import { asSystem } from "../roles";
import { isPerson, roleFor } from "../team-role";
import { mustWorkAt } from "./shops";

/**
 * Who works at a shop. Every change asks the database first whether this person is an owner there. The rows are then
 * written by our server, because an invite carries a secret and a hand-over touches two people.
 */
export function teamStore(trx: Scoped, who: Who): Team {
  const owner = (shopId: string) => mustWorkAt(trx, who, shopId, "owner");
  const asOwner = async <T>(shopId: string, work: () => Promise<T>): Promise<T> => {
    await owner(shopId);
    return asSystem(trx, work);
  };

  /** Whoever got it reads that it has ended. */
  const takeBack = (shopId: string, at: Date) =>
    trx
      .updateTable("staff_invite")
      .set({ taken_back_at: at })
      .where("roastery_id", "=", shopId)
      .where("accepted_at", "is", null)
      .where("taken_back_at", "is", null);

  return {
    async roleOf(shopId, userId) {
      const row = await trx
        .selectFrom("roastery_member")
        .select("role")
        .where("roastery_id", "=", shopId)
        .where("user_id", "=", userId)
        .executeTakeFirst();
      return row ? roleFor(row.role) : null;
    },

    async mayWrite(shopId, userId) {
      const m = await trx
        .selectFrom("roastery_member")
        .select(["role", "answers_customers"])
        .where("roastery_id", "=", shopId)
        .where("user_id", "=", userId)
        .executeTakeFirst();
      return m !== undefined && mayWriteAs(roleFor(m.role), m.answers_customers);
    },

    member: (shopId, userId) =>
      asOwner(shopId, async () => {
        const m = await trx
          .selectFrom("roastery_member")
          .selectAll()
          .where("roastery_id", "=", shopId)
          .where("user_id", "=", userId)
          .forNoKeyUpdate()
          .executeTakeFirst();
        return m && isPerson(m)
          ? { userId, role: m.role, seesReview: m.sees_review, answersCustomers: m.answers_customers }
          : null;
      }),

    members: (shopId) =>
      asOwner(shopId, async () => {
        const rows = await trx
          .selectFrom("roastery_member as m")
          .innerJoin("auth_user as u", "u.id", "m.user_id")
          .select(["m.user_id", "m.role", "m.sees_review", "m.answers_customers", "u.email"])
          .where("m.roastery_id", "=", shopId)
          .execute();
        return rows.filter(isPerson).map((m) => ({
          userId: m.user_id,
          role: m.role,
          seesReview: m.sees_review,
          answersCustomers: m.answers_customers,
          email: m.email,
        }));
      }),

    invite: (o) =>
      asOwner(o.shopId, async () => {
        await takeBack(o.shopId, o.at).where("email", "=", o.email).execute();
        const { id } = await trx
          .insertInto("staff_invite")
          .values({
            roastery_id: o.shopId,
            email: o.email,
            role: o.role,
            invited_by: o.by,
            // The link is signed and carries the id of this row, so there is no word to keep.
            token_hash: sql<string>`gen_random_uuid()::text`,
            expires_at: o.until,
            created_at: o.at,
          })
          .returning("id")
          .executeTakeFirstOrThrow();
        return { id };
      }),

    invitedSince: (shopId, since) =>
      asOwner(shopId, async () => {
        const { n } = await trx
          .selectFrom("staff_invite")
          .select((e) => e.fn.countAll<string>().as("n"))
          .where("roastery_id", "=", shopId)
          .where("created_at", ">", since)
          .executeTakeFirstOrThrow();
        return Number(n);
      }),

    invites: (shopId) =>
      asOwner(shopId, () =>
        trx
          .selectFrom("staff_invite")
          .select(["id", "email", "role"])
          .where("roastery_id", "=", shopId)
          .where("accepted_at", "is", null)
          .where("taken_back_at", "is", null)
          .orderBy("created_at")
          .execute(),
      ),

    async endedInvites(now) {
      const rows = await trx
        .selectFrom("staff_invite as i")
        .innerJoin("roastery as r", "r.id", "i.roastery_id")
        .select(["i.id", "i.roastery_id", "i.email"])
        .where("i.accepted_at", "is", null)
        .where("i.taken_back_at", "is", null)
        .where("i.expires_at", "<=", now)
        // The job comes every night. What ended long before it was there is no news.
        .where("i.expires_at", ">", new Date(now.getTime() - 3 * 86_400_000))
        .orderBy("i.expires_at")
        .execute();
      return rows.map((i) => ({ id: i.id, shopId: i.roastery_id, email: i.email }));
    },

    takeInviteBack: (shopId, id, at) =>
      asOwner(shopId, async () => {
        await takeBack(shopId, at)
          .where("email", "in", (q) =>
            q
              .selectFrom("staff_invite")
              .select("email")
              .where("roastery_id", "=", shopId)
              .where("id", "=", id),
          )
          .execute();
      }),

    welcome: (kind, id) =>
      asSystem(trx, async () => {
        const { rows } = await (kind === "invite"
          ? sql<WelcomeRow>`
              select i.id, r.id as shop, r.slug, r.name, i.email::text, i.role, i.invited_by as by_id, u.name as by_name,
                     i.expires_at, i.accepted_at is not null as used, i.taken_back_at is not null as cancelled, true as confirmed
              from staff_invite i
              join roastery r on r.id = i.roastery_id
              left join auth_user u on u.id = i.invited_by
              where i.id = ${id}::uuid for no key update of i`
          : sql<WelcomeRow>`
              select t.id, r.id as shop, r.slug, r.name, t.to_email::text as email, 'owner' as role, t.from_user as by_id,
                     u.name as by_name, t.expires_at, t.accepted_at is not null as used,
                     t.cancelled_at is not null as cancelled, t.confirmed_at is not null as confirmed
              from ownership_transfer t
              join roastery r on r.id = t.roastery_id
              left join auth_user u on u.id = t.from_user
              where t.id = ${id}::uuid for no key update of t`
        ).execute(trx);
        const w = rows[0];
        if (!w) return null;
        return {
          id: w.id,
          kind,
          shop: { id: w.shop, slug: w.slug, name: w.name },
          email: w.email,
          role: w.role,
          by: { userId: w.by_id, name: w.by_name ?? w.name },
          expiresAt: w.expires_at,
          state: w.used ? "used" : w.cancelled ? "cancelled" : w.confirmed ? "open" : "not_confirmed",
        } satisfies Welcome;
      }),

    accepted: (w, at) =>
      asSystem(trx, async () => {
        const done = await trx
          .updateTable(w.kind === "invite" ? "staff_invite" : "ownership_transfer")
          .set({ accepted_at: at })
          .where("id", "=", w.id)
          .where("accepted_at", "is", null)
          .executeTakeFirst();
        return done.numUpdatedRows === 1n;
      }),

    add: (shopId, userId, role, at) =>
      asOwner(shopId, async () => {
        await trx
          .insertInto("roastery_member")
          .values({ roastery_id: shopId, user_id: userId, role, created_at: at })
          .onConflict((c) => c.columns(["roastery_id", "user_id"]).doUpdateSet({ role }))
          .execute();
      }),

    change: (shopId, userId, set) =>
      asOwner(shopId, async () => {
        const values = {
          role: set.role,
          sees_review: set.seesReview,
          answers_customers: set.answersCustomers,
        };
        if (changesNothing(values)) return;
        const done = await trx
          .updateTable("roastery_member")
          .set(values)
          .where("roastery_id", "=", shopId)
          .where("user_id", "=", userId)
          .executeTakeFirst();
        if (done.numUpdatedRows === 0n) throw new NotFound("member");
      }),

    remove: (shopId, userId) =>
      asOwner(shopId, async () => {
        // What they chose to hear and their calendar go with them (`member_leaves`).
        await trx
          .deleteFrom("roastery_member")
          .where("roastery_id", "=", shopId)
          .where("user_id", "=", userId)
          .execute();
      }),

    async setAlerts(shopId, userId, alerts) {
      for (const [topic, enabled] of Object.entries(alerts)) {
        await trx
          .insertInto("roastery_alert")
          .values({ roastery_id: shopId, user_id: userId, topic: topic as "problem", enabled })
          .onConflict((c) => c.columns(["roastery_id", "user_id", "topic"]).doUpdateSet({ enabled }))
          .execute();
      }
    },

    handOver: (o) =>
      asOwner(o.shopId, async () => {
        await trx
          .updateTable("ownership_transfer")
          .set({ cancelled_at: o.at })
          .where("roastery_id", "=", o.shopId)
          .where("accepted_at", "is", null)
          .where("cancelled_at", "is", null)
          .execute();
        const { id } = await trx
          .insertInto("ownership_transfer")
          .values({
            roastery_id: o.shopId,
            from_user: o.from,
            to_email: o.to,
            token_hash: sql<string>`gen_random_uuid()::text`,
            expires_at: o.until,
            created_at: o.at,
          })
          .returning("id")
          .executeTakeFirstOrThrow();
        return { id };
      }),

    openHandOver: (shopId) =>
      asOwner(shopId, async () => {
        const t = await trx
          .selectFrom("ownership_transfer")
          .select(["id", "from_user", "to_email"])
          .where("roastery_id", "=", shopId)
          .where("accepted_at", "is", null)
          .where("cancelled_at", "is", null)
          .orderBy("created_at", "desc")
          .forNoKeyUpdate()
          .executeTakeFirst();
        return t ? { id: t.id, from: t.from_user, to: t.to_email } : null;
      }),

    confirmHandOver: (id, at) =>
      asSystem(trx, async () => {
        await trx.updateTable("ownership_transfer").set({ confirmed_at: at }).where("id", "=", id).execute();
      }),

    cancelHandOver: (id, at) =>
      asSystem(trx, async () => {
        await trx.updateTable("ownership_transfer").set({ cancelled_at: at }).where("id", "=", id).execute();
      }),

    onlyFor: (shopId, owner, at) =>
      asSystem(trx, async () => {
        // The letters about their last money still find them.
        await sql`
          insert into ownership_transfer (roastery_id, from_user, to_email, token_hash, expires_at, accepted_at)
          select m.roastery_id, m.user_id, u.email, gen_random_uuid()::text, ${at}, ${at}
          from roastery_member m, auth_user u
          where m.roastery_id = ${shopId} and m.role = 'owner' and m.user_id <> ${owner} and u.id = ${owner}`.execute(
          trx,
        );
        await trx
          .deleteFrom("roastery_member")
          .where("roastery_id", "=", shopId)
          .where("user_id", "!=", owner)
          .execute();
        await trx
          .updateTable("shop_device")
          .set({ signed_out_at: at, signed_out_by: owner, code: null, acts_for: null, acts_until: null })
          .where("roastery_id", "=", shopId)
          .where("signed_out_at", "is", null)
          .execute();
        await takeBack(shopId, at).execute();
        await trx
          .updateTable("ownership_transfer")
          .set({ cancelled_at: at })
          .where("roastery_id", "=", shopId)
          .where("accepted_at", "is", null)
          .where("cancelled_at", "is", null)
          .execute();
      }),

    startOver: (shopId, at) =>
      asSystem(trx, async () => {
        await trx
          .updateTable("roastery")
          .set((e) => ({
            owner_since: at,
            stripe_account_id: null,
            payouts_enabled: false,
            bank_last4: null,
            legal_name: null,
            tax_account: null,
            // Orders wait until the new owner has signed. Paid ones go on.
            held_because: e
              .case()
              .when("status", "in", ["active", "paused"])
              .then("agreement_missing" as const)
              .else(null)
              .end(),
          }))
          .where("id", "=", shopId)
          .execute();
      }),

    request: (shopId, id) =>
      asOwner(shopId, async () => {
        const r = await trx
          .selectFrom("access_request as q")
          .leftJoin("listing_claim as c", "c.id", "q.claim_id")
          .select(["q.id", "q.roastery_id", "q.claim_id", "c.user_id", "q.email", "q.says", "q.answered_at"])
          .where("q.id", "=", id)
          .where("q.roastery_id", "=", shopId)
          .forNoKeyUpdate("q")
          .executeTakeFirst();
        return r
          ? ({
              id: r.id,
              shopId: r.roastery_id,
              claimId: r.claim_id,
              userId: r.user_id,
              email: r.email,
              says: r.says,
              answered: r.answered_at !== null,
            } satisfies AccessRequest)
          : null;
      }),

    answerRequest: (id, answer, by, at) =>
      asSystem(trx, async () => {
        await trx
          .updateTable("access_request")
          .set({ answer, answered_by: by, answered_at: at })
          .where("id", "=", id)
          .where("answer", "is", null)
          .execute();
      }),
  };
}

interface WelcomeRow {
  readonly id: string;
  readonly shop: string;
  readonly slug: string;
  readonly name: string;
  readonly email: string;
  readonly role: TeamRole;
  readonly by_id: string;
  readonly by_name: string | null;
  readonly expires_at: Date;
  readonly used: boolean;
  readonly cancelled: boolean;
  readonly confirmed: boolean;
}
