import { SYSTEM } from "@eightblocks/core";
import { sql } from "kysely";
import { withActor } from "./actor";
import type { Database } from "./database";
import { asSystem } from "./roles";
import { ourLogStore, ourStaffStore } from "./stores/ours";

/**
 * Puts the first of our own people on the list, so somebody can open our own pages (Web 10.17, 10.18). Only while nobody is on
 * it who may do everything: after that, people are added on the page, where the log keeps who did it.
 */
export async function firstOfUs(
  database: Database,
  who: { readonly email: string; readonly name: string },
  at: Date,
): Promise<"added" | "somebody_is_there"> {
  const email = who.email.trim().toLowerCase();
  const name = who.name.trim();
  if (!/^\S+@\S+\.\S+$/.test(email)) throw new Error(`"${who.email}" is not an email address`);
  if (name.length === 0) throw new Error("A name, please");
  return withActor(database, SYSTEM, (trx) =>
    asSystem(trx, async () => {
      // Two people who start it at the same time do not both become the first one.
      await sql`lock table our_staff in share row exclusive mode`.execute(trx);
      const there = await trx
        .selectFrom("our_staff")
        .select("email")
        .where("can", "=", "everything")
        .where("removed_at", "is", null)
        .limit(1)
        .executeTakeFirst();
      if (there) return "somebody_is_there";
      const row = { name, can: "everything" as const, added_by: "first-of-us", added_at: at };
      await trx
        .insertInto("our_staff")
        .values({ email, ...row })
        .onConflict((c) =>
          c.column("email").doUpdateSet({ ...row, removed_at: null, passkey_since: null, passkey_of: null }),
        )
        .execute();
      await trx
        .insertInto("audit_log")
        .values({
          actor: "first-of-us",
          action: "staff_added",
          target_kind: "staff",
          target_id: email,
          after: JSON.stringify({ name, can: "everything" }),
          created_at: at,
        })
        .execute();
      return "added";
    }),
  );
}

/**
 * "My phone is gone", and there is nobody else who could press the button on "Staff and log" (Web 10.17). Whoever has the login of
 * the owner may do this: with it they could change every table anyway. Everything that person is signed in on is signed out.
 */
export function lostPasskey(
  database: Database,
  email: string,
  at: Date,
): Promise<"forgotten" | "not_on_the_list"> {
  const theirs = email.trim().toLowerCase();
  return withActor(database, SYSTEM, async (trx) => {
    const staff = ourStaffStore(trx);
    if (!(await staff.get(theirs))) return "not_on_the_list";
    await staff.forgetPasskeys(theirs);
    await ourLogStore(trx).write({
      by: "lost-passkey",
      what: "passkey",
      about: { kind: "staff", id: theirs },
      after: { forgotten: true },
      at,
    });
    return "forgotten";
  });
}
