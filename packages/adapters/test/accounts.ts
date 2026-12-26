import type { Client } from "pg";

/** The database keeps no row for somebody without an account (migration 0054), so the people of a test have one. */
export const accountsFor = (client: Client, ...ids: string[]): Promise<unknown> =>
  client.query(
    "insert into auth_user (id, email, email_verified) select x, lower(x) || '@example.com', true from unnest($1::text[]) as t (x)",
    [ids],
  );
