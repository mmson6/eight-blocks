import type { Phones } from "@eightblocks/core";
import type { Scoped } from "../actor";
import { asSystem } from "../roles";

export function phoneStore(trx: Scoped): Phones {
  return {
    keep: ({ sessionId, userId, platform, token, liveToken, hasWidget, at }) =>
      asSystem(trx, async () => {
        // It was given to somebody else, or signed out and in again.
        await trx
          .deleteFrom("device")
          .where("push_token", "=", token)
          .where("session_id", "!=", sessionId)
          .execute();
        const row = {
          platform,
          push_token: token,
          live_token: liveToken,
          has_widget: hasWidget,
          last_seen_at: at,
        };
        await trx
          .insertInto("device")
          .values({ session_id: sessionId, user_id: userId, created_at: at, ...row })
          .onConflict((c) => c.column("session_id").doUpdateSet(row))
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
