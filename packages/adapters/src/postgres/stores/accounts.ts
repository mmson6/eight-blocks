import {
  type Accounts,
  EMAIL_TOPICS,
  type EmailTopic,
  NotFound,
  ON_AT_FIRST,
  type SavedAddress,
} from "@eightblocks/core";
import { sql } from "kysely";
import type { Scoped } from "../actor";
import { customerOf, dropLonely, knownCustomer } from "../customer";
import { REPORT_IS_OPEN } from "../open-matters";
import { asSystem } from "../roles";
import { forgetCheckouts, forgetMails } from "./forget";

/** Orders that somebody still waits for. */
const ON_THE_WAY: readonly string[] = ["placed", "scheduled", "roasted", "ready", "shipped"];

/** On the way, or over with something that is still open: a report or a bank without an answer, or money that may not be there yet. */
const isNotOver = (moneyBackSince: Date) => sql`o.status <> 'draft' and (
  o.status = any (${[...ON_THE_WAY]})
  or exists (select 1 from problem_report p
             where p.order_id = o.id and p.status in ${REPORT_IS_OPEN})
  or exists (select 1 from bank_dispute d where d.checkout_id = o.checkout_id and d.status in ('open', 'sent'))
  or exists (select 1 from refund f where f.order_id = o.id
             and (f.status = 'waiting' or f.created_at > ${moneyBackSince}
                  -- Their bank did not take it, and nobody has sent it another way yet.
                  or (f.came_back_at is not null and f.other_way_at is null))))`;

/** Addresses are written as the person themselves. Everything else our server does for them. */
export function accountStore(trx: Scoped): Accounts {
  /** Orders of this person that still need a name and an address. */
  const mineNotOver = async (userId: string, moneyBackSince: Date) => {
    const { rows } = await sql<{ checkout_id: string; status: string }>`
      select o.checkout_id, o.status from orders o
      where o.user_id = ${userId} and not o.is_test and ${isNotOver(moneyBackSince)}`.execute(trx);
    return rows;
  };

  return {
    get: (userId) =>
      asSystem(trx, async () => {
        const u = await trx
          .selectFrom("auth_user")
          .select(["name", "email"])
          .where("id", "=", userId)
          .forNoKeyUpdate()
          .executeTakeFirst();
        return u ?? null;
      }),

    rename: (userId, name) =>
      asSystem(trx, async () => {
        await trx.updateTable("auth_user").set({ name }).where("id", "=", userId).execute();
      }),

    setEmail: (userId, email) =>
      asSystem(trx, async () => {
        const taken = await trx
          .selectFrom("auth_user")
          .select("id")
          .where("email", "=", email.toLowerCase())
          .where("id", "!=", userId)
          .executeTakeFirst();
        if (taken) return false;
        await trx
          .updateTable("auth_user")
          .set({ email: email.toLowerCase(), email_verified: true })
          .where("id", "=", userId)
          .execute();
        return true;
      }),

    addEmailChange: async (o) => {
      const { id } = await trx
        .insertInto("email_change")
        .values({
          user_id: o.userId,
          old_email: o.from,
          new_email: o.to,
          token_hash: o.tokenHash,
          changed_at: o.at,
          undo_until: o.undoUntil,
        })
        .returning("id")
        .executeTakeFirstOrThrow();
      return id;
    },
    emailChange: async (tokenHash) => {
      const c = await trx
        .selectFrom("email_change")
        .selectAll()
        .where("token_hash", "=", tokenHash)
        .forNoKeyUpdate()
        .executeTakeFirst();
      return c
        ? {
            id: c.id,
            userId: c.user_id,
            from: c.old_email,
            to: c.new_email,
            changedAt: c.changed_at,
            undoUntil: c.undo_until,
            undoneAt: c.undone_at,
          }
        : null;
    },
    emailChangeUndone: async (c, at) => {
      await trx
        .updateTable("email_change")
        .set({ undone_at: at })
        .where("user_id", "=", c.userId)
        .where("changed_at", ">=", c.changedAt)
        .where("undone_at", "is", null)
        .execute();
    },

    moveAddress: async (from, to, hashes) => {
      // The same wish may wait for both addresses already. Then the one for the new address counts.
      await sql`
        delete from waitlist w where w.email = ${from} and w.notified_at is null
          and exists (select 1 from waitlist x where x.email = ${to} and x.notified_at is null and x.kind = w.kind
                      and x.listing_id is not distinct from w.listing_id
                      and x.product_id is not distinct from w.product_id
                      and x.roastery_id is not distinct from w.roastery_id
                      and x.query is not distinct from w.query)`.execute(trx);
      await trx.updateTable("waitlist").set({ email: to }).where("email", "=", from).execute();
      await sql`
        insert into email_off (email_hash, topic, roastery_id, off_at)
        select ${hashes.to}, topic, roastery_id, off_at from email_off where email_hash = ${hashes.from}
        on conflict do nothing`.execute(trx);
      // What they have heard at the old address is not news at the new one.
      await sql`
        insert into told (who, about, roastery_id, told_on)
        select ${hashes.to}, about, roastery_id, told_on from told where who = ${hashes.from}
        on conflict do nothing`.execute(trx);
      await trx.deleteFrom("told").where("who", "=", hashes.from).execute();
    },

    dropPasskeys: async (userId) => {
      await asSystem(trx, () =>
        sql`delete from auth_passkey p where p.user_id = ${userId}
              and not exists (select 1 from our_staff s where s.passkey_of = p.user_id and s.removed_at is null)`.execute(
          trx,
        ),
      );
    },
    endSessions: async (userId, except) => {
      let gone = trx.deleteFrom("auth_session").where("user_id", "=", userId);
      if (except) gone = gone.where("id", "!=", except);
      await gone.execute();
    },
    dropWaysSince: async (userId, since) => {
      await trx
        .deleteFrom("auth_account")
        .where("user_id", "=", userId)
        .where("created_at", ">", since)
        .execute();
      await trx
        .deleteFrom("auth_passkey")
        .where("user_id", "=", userId)
        .where("created_at", ">", since)
        .execute();
    },

    addresses: async (userId) => {
      const rows = await trx
        .selectFrom("saved_address")
        .selectAll()
        .where("user_id", "=", userId)
        .orderBy("is_default", "desc")
        .orderBy("created_at")
        .execute();
      return rows.map(
        (a): SavedAddress => ({
          id: a.id,
          recipient: a.recipient,
          street: a.street,
          unit: a.unit,
          city: a.city,
          region: a.region,
          postalCode: a.postal_code,
          checked: a.checked,
          isDefault: a.is_default,
        }),
      );
    },
    saveAddress: async (userId, a) => {
      if (a.isDefault) {
        await trx
          .updateTable("saved_address")
          .set({ is_default: false })
          .where("user_id", "=", userId)
          .where("is_default", "=", true)
          .execute();
      }
      const values = {
        recipient: a.recipient,
        street: a.street,
        unit: a.unit,
        city: a.city,
        region: a.region.toUpperCase(),
        postal_code: a.postalCode,
        checked: a.checked,
        is_default: a.isDefault,
      };
      const saved = a.id
        ? await trx
            .updateTable("saved_address")
            .set(values)
            .where("id", "=", a.id)
            .where("user_id", "=", userId)
            .returning("id")
            .executeTakeFirst()
        : await trx
            .insertInto("saved_address")
            .values({ user_id: userId, ...values, created_at: a.at })
            .returning("id")
            .executeTakeFirst();
      if (!saved) throw new NotFound("address");
      return saved.id;
    },
    deleteAddress: async (userId, id) => {
      const gone = await trx
        .deleteFrom("saved_address")
        .where("id", "=", id)
        .where("user_id", "=", userId)
        .returning("is_default")
        .executeTakeFirst();
      if (!gone) throw new NotFound("address");
      if (!gone.is_default) return;
      await trx
        .updateTable("saved_address")
        .set({ is_default: true })
        .where("id", "=", (q) =>
          q
            .selectFrom("saved_address")
            .select("id")
            .where("user_id", "=", userId)
            .orderBy("created_at", "desc")
            .limit(1),
        )
        .execute();
    },

    emailTopics: async (userId, emailHash) => {
      const wanted = await trx
        .selectFrom("message_preference")
        .select(["topic", "enabled"])
        .where("user_id", "=", userId)
        .where("channel", "=", "email")
        .execute();
      const off = await trx
        .selectFrom("email_off")
        .select("topic")
        .where("email_hash", "=", emailHash)
        .where("roastery_id", "is", null)
        .execute();
      const isOff = (topic: EmailTopic) => off.some((o) => o.topic === topic || o.topic === "everything");
      return Object.fromEntries(
        EMAIL_TOPICS.map((t) => [
          t,
          (wanted.find((x) => x.topic === t)?.enabled ?? ON_AT_FIRST[t]) && !isOff(t),
        ]),
      ) as Record<EmailTopic, boolean>;
    },
    saveTaste: async (userId, { brew, family, bagLastsDays }, at) => {
      if (!brew && !family && !bagLastsDays) {
        await trx.deleteFrom("taste_profile").where("user_id", "=", userId).execute();
        return;
      }
      const answers = {
        brew_method: brew,
        flavor_family: family,
        bag_lasts_days: bagLastsDays,
        updated_at: at,
      };
      await trx
        .insertInto("taste_profile")
        .values({ user_id: userId, ...answers })
        .onConflict((c) => c.column("user_id").doUpdateSet(answers))
        .execute();
    },
    nameForCounter: (userId, name) =>
      asSystem(trx, async () => {
        await trx
          .insertInto("customer_profile")
          .values({ user_id: userId, name_for_counter: name })
          .onConflict((c) => c.column("user_id").doUpdateSet({ name_for_counter: name }))
          .execute();
      }),
    tasteFromOrders: (userId, on) =>
      asSystem(trx, async () => {
        await trx
          .insertInto("customer_profile")
          .values({ user_id: userId, suggest_from_orders: on })
          .onConflict((c) => c.column("user_id").doUpdateSet({ suggest_from_orders: on }))
          .execute();
      }),

    setEmailTopic: async (userId, emailHash, topic, on, at) => {
      await trx
        .insertInto("message_preference")
        .values({ user_id: userId, channel: "email", topic, enabled: on, updated_at: at })
        .onConflict((c) =>
          c.columns(["user_id", "channel", "topic"]).doUpdateSet({ enabled: on, updated_at: at }),
        )
        .execute();
      const mine = trx
        .deleteFrom("email_off")
        .where("email_hash", "=", emailHash)
        .where("roastery_id", "is", null);
      const stop = (topics: readonly EmailTopic[]) =>
        topics.length === 0
          ? undefined
          : trx
              .insertInto("email_off")
              .values(topics.map((t) => ({ email_hash: emailHash, topic: t, off_at: at })))
              .onConflict((c) => c.doNothing())
              .execute();
      if (!on) {
        await stop([topic]);
        return;
      }
      await mine.where("topic", "=", topic).execute();
      // "No more emails from us" becomes a stop for each of the others.
      const everything = await mine.where("topic", "=", "everything").returning("topic").execute();
      if (everything.length > 0) await stop(EMAIL_TOPICS.filter((t) => t !== topic));
    },

    followNew: async (userId, checkoutId, at) => {
      await sql`
        insert into roastery_follow (customer_id, roastery_id, created_at)
        select o.customer_id, o.roastery_id, ${at} from orders o
        where o.checkout_id = ${checkoutId}
          and not exists (select 1 from orders x join checkout c on c.id = x.checkout_id
                          where x.user_id = ${userId} and x.roastery_id = o.roastery_id
                            and x.checkout_id <> o.checkout_id and c.status = 'paid')
        on conflict do nothing`.execute(trx);
    },

    cardHolder: async (userId) => {
      const h = await trx
        .selectFrom("stripe_customer")
        .select("stripe_customer_id")
        .where("user_id", "=", userId)
        .executeTakeFirst();
      return h?.stripe_customer_id ?? null;
    },
    setCardHolder: async (userId, holder, at) => {
      await trx
        .insertInto("stripe_customer")
        .values({ user_id: userId, stripe_customer_id: holder, created_at: at })
        .onConflict((c) => c.column("user_id").doNothing())
        .execute();
      const { stripe_customer_id } = await trx
        .selectFrom("stripe_customer")
        .select("stripe_customer_id")
        .where("user_id", "=", userId)
        .executeTakeFirstOrThrow();
      return stripe_customer_id;
    },

    ownedShops: (userId) =>
      trx
        .selectFrom("roastery_member as m")
        .innerJoin("roastery as r", "r.id", "m.roastery_id")
        .select(["r.slug", "r.name"])
        .where("m.user_id", "=", userId)
        .where("m.role", "=", "owner")
        .where("r.status", "!=", "offboarded")
        .where(({ not, exists, selectFrom }) =>
          not(
            exists(
              selectFrom("roastery_member as o")
                .select("o.user_id")
                .whereRef("o.roastery_id", "=", "m.roastery_id")
                .where("o.role", "=", "owner")
                .where("o.user_id", "!=", userId),
            ),
          ),
        )
        .orderBy("r.name")
        .execute(),
    ordersNotOver: async (userId, { moneyBackSince }) => {
      const open = await mineNotOver(userId, moneyBackSince);
      const onTheWay = open.filter((o) => ON_THE_WAY.includes(o.status)).length;
      return { onTheWay, notFinished: open.length - onTheWay };
    },
    addLeaving: async (o) => {
      const { id } = await trx
        .insertInto("account_deletion")
        .values({ user_id: o.userId, email: o.email, because: o.because, asked_at: o.at })
        .returning("id")
        .executeTakeFirstOrThrow();
      return id;
    },

    forget: async ({ userId, email, emailHash, moneyBackSince, at }) => {
      const stay = [...new Set((await mineNotOver(userId, moneyBackSince)).map((o) => o.checkout_id))];
      const all = await trx.selectFrom("checkout").select("id").where("user_id", "=", userId).execute();
      await forgetCheckouts(
        trx,
        all.map((c) => c.id).filter((id) => !stay.includes(id)),
        at,
      );
      if (stay.length > 0) {
        await trx
          .updateTable("checkout")
          .set({ user_id: null, points_held: 0 })
          .where("id", "in", stay)
          .execute();
      }
      await forgetQuestions(trx, { userId, email });
      await forgetMails(trx, email, stay);

      // What is only about them. A subscription goes before the address it is sent to.
      await trx.deleteFrom("subscription").where("user_id", "=", userId).execute();
      for (const table of [
        "brew_log",
        "shelf_bag",
        "taste_profile",
        "device",
        "notice",
        "customer_profile",
      ] as const) {
        await trx.deleteFrom(table).where("user_id", "=", userId).execute();
      }
      for (const table of ["saved_address", "message_preference", "email_change"] as const) {
        await trx.deleteFrom(table).where("user_id", "=", userId).execute();
      }
      await sql`select forget_in_shops(${userId})`.execute(trx);
      for (const table of ["roastery_follow", "customer_roastery_link"] as const) {
        await trx.deleteFrom(table).where("customer_id", "=", customerOf(userId)).execute();
      }
      for (const table of ["waitlist", "access_request"] as const) {
        await trx.deleteFrom(table).where("email", "=", email).execute();
      }
      await trx.deleteFrom("told").where("who", "=", emailHash).execute();
      // Whom we have stopped stays stopped, or they would order again in the next minute. A stop that we took back is over.
      const stops = sql`(user_id = ${userId} or email = ${email})`;
      await sql`delete from account_stop where lifted_at is not null and ${stops}`.execute(trx);
      await sql`update account_stop set user_id = null, email = null, email_hash = ${emailHash} where ${stops}`.execute(
        trx,
      );
      await trx
        .deleteFrom("staff_invite")
        .where("email", "=", email)
        .where("accepted_at", "is", null)
        .execute();
      // Friends keep what they were promised. Whose link it was is not known anymore.
      for (const table of ["roastery_alert", "roastery_member", "stripe_customer", "invite_code"] as const) {
        await trx.deleteFrom(table).where("user_id", "=", userId).execute();
      }
      await trx
        .updateTable("listing_claim")
        .set({ person_name: null, sent_to: null })
        .where("user_id", "=", userId)
        .execute();
      // Answers that are remembered for a second press hold names, too.
      await sql`delete from idempotency_key where actor like ${`%${userId}%`} or key like ${`%${userId}%`}`.execute(
        trx,
      );
      // With the person go their sessions, Google, Apple and passkeys. The address stays as long as an order of theirs goes on.
      await trx.deleteFrom("auth_user").where("id", "=", userId).execute();
      const { id } = await trx
        .selectFrom("customer")
        .select("id")
        .where("email", "=", email)
        .executeTakeFirstOrThrow();
      await dropLonely(trx, [id]);
    },

    leaversDone: async (overSince) => {
      const { rows } = await sql<{ id: string; email: string }>`
        select d.id, d.email from account_deletion d
        where d.done_at is null and d.email is not null and not exists (
          select 1 from customer k join checkout c on c.customer_id = k.id join orders o on o.checkout_id = c.id
          where k.email = d.email and c.user_id is null and not o.is_test and o.status <> 'draft'
            and (${isNotOver(overSince)}
                 or exists (select 1 from order_event e where e.order_id = o.id and e.occurred_at > ${overSince})))
        order by d.asked_at limit 200`.execute(trx);
      return rows;
    },
    finishLeaving: async (l, at) => {
      const back = await trx
        .selectFrom("auth_user")
        .select("id")
        .where("email", "=", l.email.toLowerCase())
        .executeTakeFirst();
      const left = await trx
        .selectFrom("checkout")
        .select("id")
        .where("customer_id", "=", knownCustomer({ userId: null, email: l.email }))
        .where("user_id", "is", null)
        .execute();
      await forgetCheckouts(
        trx,
        left.map((c) => c.id),
        at,
      );
      await forgetQuestions(trx, { userId: null, email: l.email });
      // Whoever came back gets emails at the same address again.
      if (!back) await forgetMails(trx, l.email, []);
      await trx
        .updateTable("account_deletion")
        .set({ done_at: at, user_id: null, email: null })
        .where("id", "=", l.id)
        .execute();
      return { isBack: back !== undefined };
    },
  };
}

/** What they wrote to us. A conversation about an order goes with the order (`forgetCheckouts`), and with an open one it goes on by email. */
async function forgetQuestions(
  trx: Scoped,
  o: { readonly userId: string | null; readonly email: string },
): Promise<void> {
  await trx
    .deleteFrom("support_thread")
    .where("order_id", "is", null)
    .where((e) => e.or([e("email", "=", o.email), ...(o.userId ? [e("user_id", "=", o.userId)] : [])]))
    .execute();
}
