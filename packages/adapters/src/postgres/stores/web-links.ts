import type { WebLinks } from "@eightblocks/core";
import type { Scoped } from "../actor";
import { asSystem } from "../roles";

/** Links from the app into the website (`use-cases/shop/web-links.ts`). */
export function webLinkStore(trx: Scoped): WebLinks {
  return {
    add: ({ tokenHash, userId, sessionId, path, endsAt, until }) =>
      asSystem(trx, async () => {
        await trx
          .insertInto("web_link")
          .values({
            token_hash: tokenHash,
            user_id: userId,
            session_id: sessionId,
            path,
            ends_at: endsAt,
            until,
          })
          .execute();
      }),
    take: (tokenHash, now) =>
      asSystem(trx, async () => {
        const row = await trx
          .updateTable("web_link")
          .set({ used_at: now })
          .where("token_hash", "=", tokenHash)
          .where("used_at", "is", null)
          .where("until", ">", now)
          .returningAll()
          .executeTakeFirst();
        return row
          ? { userId: row.user_id, sessionId: row.session_id, path: row.path, endsAt: row.ends_at }
          : null;
      }),
    hang: (pageSessionId, sessionId) =>
      asSystem(trx, async () => {
        await trx
          .updateTable("auth_session")
          .set({ opened_from: sessionId })
          .where("id", "=", pageSessionId)
          .execute();
      }),
  };
}
