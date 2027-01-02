import {
  NotFound,
  type OurCustomers,
  type OurLetters,
  type OurLog,
  type OurStaff,
  type PersonWeKnow,
  type Secrets,
} from "@eightblocks/core";
import { sql } from "kysely";
import type { Scoped } from "../actor";
import { asSystem } from "../roles";
import { isAbout } from "../stopped";

/** What we did ourselves. A line can be written and read, and nothing else. */
export const ourLogStore = (trx: Scoped): OurLog => ({
  write: (l) =>
    asSystem(trx, async () => {
      await trx
        .insertInto("audit_log")
        .values({
          actor: l.by,
          action: l.what,
          target_kind: l.about.kind,
          target_id: l.about.id,
          before: l.before ? JSON.stringify(l.before) : null,
          after: l.after ? JSON.stringify(l.after) : null,
          because: l.because?.trim().slice(0, 500) || null,
          created_at: l.at,
        })
        .execute();
    }),
});

export function ourStaffStore(trx: Scoped): OurStaff {
  const rows = () =>
    trx
      .selectFrom("our_staff")
      .select(["email", "name", "can", "passkey_since"])
      .where("removed_at", "is", null);
  const toMember = (r: Awaited<ReturnType<ReturnType<typeof rows>["executeTakeFirstOrThrow"]>>) => ({
    email: r.email.toLowerCase(),
    name: r.name,
    can: r.can,
    passkeySince: r.passkey_since,
  });
  const forgetPasskeys = (email: string): Promise<void> =>
    asSystem(trx, async () => {
      const theirs = sql`(select id from auth_user where lower(email) = ${email.toLowerCase()}
        union all select passkey_of from our_staff where email = ${email} and passkey_of is not null)`;
      await sql`delete from auth_passkey where user_id in ${theirs}`.execute(trx);
      await sql`delete from auth_session where user_id in ${theirs}`.execute(trx);
      const none = { passkey_since: null, passkey_of: null };
      await trx.updateTable("our_staff").set(none).where("email", "=", email).execute();
    });
  return {
    get: (email) =>
      asSystem(trx, async () => {
        const r = await rows().where("email", "=", email).forNoKeyUpdate().executeTakeFirst();
        return r ? toMember(r) : null;
      }),
    all: () => asSystem(trx, async () => (await rows().orderBy("added_at").execute()).map(toMember)),
    add: (o) =>
      asSystem(trx, async () => {
        // A key from before does not count, so nobody can have put one there and waited. And the same device makes a new one only once it is gone.
        await forgetPasskeys(o.email);
        const who = { name: o.name, can: o.can, added_by: o.by, added_at: o.at };
        await trx
          .insertInto("our_staff")
          .values({ email: o.email, ...who })
          .onConflict((c) => c.column("email").doUpdateSet({ ...who, removed_at: null }))
          .execute();
      }),
    change: (email, o) =>
      asSystem(trx, async () => {
        await trx.updateTable("our_staff").set(o).where("email", "=", email).execute();
      }),
    remove: (email, at) =>
      asSystem(trx, async () => {
        await trx.updateTable("our_staff").set({ removed_at: at }).where("email", "=", email).execute();
      }),
    hasPasskey: (email, userId, since) =>
      asSystem(trx, async () => {
        const key = { passkey_since: since, passkey_of: userId };
        await trx.updateTable("our_staff").set(key).where("email", "=", email).execute();
      }),
    madeAKey: (userId) =>
      asSystem(trx, async () => {
        const r = await trx
          .selectFrom("our_staff")
          .select("email")
          .where("passkey_of", "=", userId)
          .where("removed_at", "is", null)
          .executeTakeFirst();
        return r !== undefined;
      }),
    forgetPasskeys,
  };
}

export function ourCustomerStore(trx: Scoped, secrets: Pick<Secrets, "fingerprint">): OurCustomers {
  const open = (o: PersonWeKnow) =>
    trx.selectFrom("account_stop as s").select("s.id").where(isAbout(o, secrets));
  return {
    person: (id) =>
      asSystem(trx, async () => {
        if (id.startsWith("guest-")) {
          const c = await trx
            .selectFrom("checkout as c")
            .innerJoin("customer as k", "k.id", "c.customer_id")
            .select("k.email")
            .where("c.id", "=", id.slice("guest-".length))
            .where("c.user_id", "is", null)
            .executeTakeFirst();
          return c ? { userId: null, email: c.email.toLowerCase() } : null;
        }
        const u = await trx
          .selectFrom("auth_user")
          .select(["id", "email"])
          .where("id", "=", id)
          .executeTakeFirst();
        return u ? { userId: u.id, email: u.email.toLowerCase() } : null;
      }),
    byEmail: (email) =>
      asSystem(trx, async () => {
        const u = await trx
          .selectFrom("auth_user")
          .select("id")
          .where(sql`lower(email)`, "=", email)
          .executeTakeFirst();
        return u ? { userId: u.id } : null;
      }),
    stop: (o) =>
      asSystem(trx, async () => {
        if (await open(o).executeTakeFirst()) return false;
        await trx
          .insertInto("account_stop")
          .values({
            user_id: o.userId,
            email: o.email,
            because: o.because,
            stopped_by: o.by,
            stopped_at: o.at,
          })
          .execute();
        return true;
      }),
    resume: (o, at) =>
      asSystem(trx, async () => {
        const done = await trx
          .updateTable("account_stop")
          .set({ lifted_at: at })
          .where("id", "in", open(o))
          .executeTakeFirst();
        return done.numUpdatedRows > 0n;
      }),
    join: ({ from, to }) =>
      asSystem(trx, async () => {
        await sql`select join_accounts(${from}, ${to})`.execute(trx);
      }),
  };
}

export function ourLetterStore(trx: Scoped): OurLetters {
  const TABLE = { listing: "listing_report", concern: "concern_report" } as const;
  return {
    finish: (kind, id, o) =>
      asSystem(trx, async () => {
        const done = await trx
          .updateTable(TABLE[kind])
          .set({ handled_at: o.at, handled_by: o.by, outcome: o.outcome, answer: o.answer })
          .where("id", "=", id)
          .where("handled_at", "is", null)
          .executeTakeFirst();
        return done.numUpdatedRows === 1n;
      }),
    saveAnswer: ({ id, about, body, at }) =>
      asSystem(trx, async () => {
        const same = await trx
          .selectFrom("saved_answer")
          .select("id")
          .where("about", "=", about)
          .executeTakeFirst();
        if (same && same.id !== id) return "not_unique";
        if (!id) {
          return trx
            .insertInto("saved_answer")
            .values({ about, body, updated_at: at })
            .returning("id")
            .executeTakeFirstOrThrow();
        }
        const saved = await trx
          .updateTable("saved_answer")
          .set({ about, body, updated_at: at })
          .where("id", "=", id)
          .returning("id")
          .executeTakeFirst();
        if (!saved) throw new NotFound("answer");
        return saved;
      }),
    deleteAnswer: (id) =>
      asSystem(trx, async () => {
        const gone = await trx.deleteFrom("saved_answer").where("id", "=", id).executeTakeFirst();
        return gone.numDeletedRows === 1n;
      }),
    answerWasUsed: (id) =>
      asSystem(trx, async () => {
        await trx
          .updateTable("saved_answer")
          .set((e) => ({ times_used: e("times_used", "+", 1) }))
          .where("id", "=", id)
          .execute();
      }),
  };
}
