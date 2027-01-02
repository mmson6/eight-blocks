import type { TeamPhones } from "@eightblocks/core";
import type { Scoped } from "../actor";
import { asSystem } from "../roles";

export function teamPhoneStore(trx: Scoped): TeamPhones {
  /** null: this phone does not show our notices, and nobody has to know on which days it was used. */
  const deviceOf = (sessionId: string) =>
    trx.selectFrom("device").select("id").where("session_id", "=", sessionId).executeTakeFirst();

  return {
    keep: ({ sessionId, userId, platform, token, timeZone, hasWidget, at }) =>
      asSystem(trx, async () => {
        await trx
          .deleteFrom("device")
          .where("push_token", "=", token)
          .where("session_id", "!=", sessionId)
          .execute();
        const phone = {
          platform,
          push_token: token,
          time_zone: timeZone,
          has_widget: hasWidget,
          last_seen_at: at,
          warned_at: null,
        };
        await trx
          .insertInto("device")
          .values({ session_id: sessionId, user_id: userId, app: "roaster", created_at: at, ...phone })
          .onConflict((c) => c.column("session_id").doUpdateSet({ app: "roaster", ...phone }))
          .execute();
      }),

    used: (sessionId, shopId, day, at) =>
      asSystem(trx, async () => {
        const d = await deviceOf(sessionId);
        if (!d) return;
        await trx
          .insertInto("device_day")
          .values({ device_id: d.id, roastery_id: shopId, day })
          .onConflict((c) => c.doNothing())
          .execute();
        await trx
          .updateTable("device")
          .set({ last_seen_at: at, warned_at: null })
          .where("id", "=", d.id)
          .execute();
      }),

    setOff: (sessionId, shopId, day, isOff, at) =>
      asSystem(trx, async () => {
        const d = await deviceOf(sessionId);
        if (!d) return;
        await trx
          .insertInto("device_day")
          .values({ device_id: d.id, roastery_id: shopId, day, is_off: isOff })
          .onConflict((c) => c.columns(["device_id", "roastery_id", "day"]).doUpdateSet({ is_off: isOff }))
          .execute();
        await trx.updateTable("device").set({ last_seen_at: at }).where("id", "=", d.id).execute();
      }),

    setAlerts: (shopId, userId, alerts, at) =>
      asSystem(trx, async () => {
        const rows = Object.entries(alerts).flatMap(([topic, enabled]) =>
          enabled === undefined
            ? []
            : [
                {
                  roastery_id: shopId,
                  user_id: userId,
                  topic: topic as keyof typeof alerts,
                  enabled,
                  updated_at: at,
                },
              ],
        );
        if (rows.length === 0) return;
        await trx
          .insertInto("roastery_alert")
          .values(rows)
          .onConflict((c) =>
            c
              .columns(["roastery_id", "user_id", "topic"])
              .doUpdateSet((e) => ({ enabled: e.ref("excluded.enabled"), updated_at: at })),
          )
          .execute();
      }),

    browserIs: (sessionId, shopId, canRing, at) =>
      asSystem(trx, async () => {
        const row = { roastery_id: shopId, seen_at: at, can_ring: canRing };
        await trx
          .insertInto("browser_page")
          .values({ session_id: sessionId, ...row })
          .onConflict((c) => c.column("session_id").doUpdateSet(row))
          .execute();
      }),

    setVacation: (userId, until, at) =>
      asSystem(trx, async () => {
        await trx.deleteFrom("on_vacation").where("user_id", "=", userId).execute();
        if (until)
          await trx.insertInto("on_vacation").values({ user_id: userId, until, set_at: at }).execute();
      }),
  };
}
