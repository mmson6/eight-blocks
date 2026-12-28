import type { Phones } from "@eightblocks/core";
import type { Scoped } from "../actor";
import { asSystem } from "../roles";

export function phoneStore(trx: Scoped): Phones {
  return {
    keep: ({ sessionId, userId, platform, token, at }) =>
      asSystem(trx, async () => {
        // It was given to somebody else, or signed out and in again.
        await trx
          .deleteFrom("device")
          .where("push_token", "=", token)
          .where("session_id", "!=", sessionId)
          .execute();
        await trx
          .insertInto("device")
          .values({
            session_id: sessionId,
            user_id: userId,
            platform,
            push_token: token,
            last_seen_at: at,
            created_at: at,
          })
          .onConflict((c) =>
            c.column("session_id").doUpdateSet({ platform, push_token: token, last_seen_at: at }),
          )
          .execute();
      }),
    drop: (sessionId) =>
      asSystem(trx, async () => {
        await trx.deleteFrom("device").where("session_id", "=", sessionId).execute();
      }),
    answer: (userId, topic, on, at) =>
      asSystem(trx, async () => {
        await trx
          .insertInto("message_preference")
          .values({ user_id: userId, channel: "push", topic, enabled: on, updated_at: at })
          .onConflict((c) =>
            c.columns(["user_id", "channel", "topic"]).doUpdateSet({ enabled: on, updated_at: at }),
          )
          .execute();
      }),
  };
}
