import type { Secrets } from "@eightblocks/core";
import { sql } from "kysely";

/**
 * Whether a row `s` of `account_stop` is about this person and still counts. They stay stopped when they have deleted their account: then a
 * fingerprint stands where their address was.
 */
export const isAbout = (
  person: { readonly userId: string | null; readonly email: string | null },
  secrets: Pick<Secrets, "fingerprint">,
) => sql<boolean>`(s.lifted_at is null and (
  s.user_id = ${person.userId} or s.email = ${person.email}
  or s.email_hash = ${person.email === null ? null : secrets.fingerprint(person.email.toLowerCase())}))`;
