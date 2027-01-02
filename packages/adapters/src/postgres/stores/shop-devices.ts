import {
  type DeviceChange,
  deviceUser,
  type ItsMe,
  type ShopDevice,
  type ShopDevices,
} from "@eightblocks/core";
import type { Selectable, Updateable } from "kysely";
import type { Scoped } from "../actor";
import { asSystem } from "../roles";
import type { ItsMeTable, ShopDeviceTable } from "../schema";

const deviceFrom = (d: Selectable<ShopDeviceTable>): ShopDevice => ({
  id: d.id,
  shopId: d.roastery_id,
  userId: d.user_id,
  kind: d.kind,
  platform: d.platform,
  model: d.model,
  codeUntil: d.code_until,
  secretHash: d.secret_hash,
  signedOutAt: d.signed_out_at,
  place: d.place,
  number: d.number,
  whenHere: d.when_here,
  whenSold: d.when_sold,
  printsSold: d.prints_sold,
  staysOn: d.stays_on,
  quietUntil: d.quiet_until,
  seenAt: d.seen_at,
  battery: d.battery,
  isCharging: d.is_charging,
  version: d.version,
  canRing: d.can_ring,
  soundGoesTo: d.sound_goes_to,
  isBehind: d.is_behind,
  toldSilentOn: d.told_silent_on,
  ringAskedAt: d.ring_asked_at,
  actsFor: d.acts_for,
  actsUntil: d.acts_until,
});
const askFrom = (a: Selectable<ItsMeTable>): ItsMe => ({
  id: a.id,
  deviceId: a.device_id,
  userId: a.user_id,
  askedAt: a.asked_at,
  until: a.until,
  codeHash: a.code_hash,
  tries: a.tries,
  answer: a.answer,
});
const COLUMNS = {
  place: "place",
  number: "number",
  whenHere: "when_here",
  whenSold: "when_sold",
  printsSold: "prints_sold",
  staysOn: "stays_on",
  quietUntil: "quiet_until",
  seenAt: "seen_at",
  battery: "battery",
  isCharging: "is_charging",
  version: "version",
  canRing: "can_ring",
  soundGoesTo: "sound_goes_to",
  isBehind: "is_behind",
  toldSilentOn: "told_silent_on",
  ringAskedAt: "ring_asked_at",
  actsFor: "acts_for",
  actsUntil: "acts_until",
} as const satisfies Record<keyof DeviceChange, keyof ShopDeviceTable>;

/** Tablets and phones that belong to a shop (`use-cases/shop/devices.ts`). */
export function shopDeviceStore(trx: Scoped): ShopDevices {
  /** Pages of the website that somebody has opened on this tablet. */
  const closePages = async (userId: string) => {
    await trx
      .deleteFrom("auth_session")
      .where("opened_from", "in", (q) =>
        q.selectFrom("auth_session").select("id").where("user_id", "=", userId),
      )
      .execute();
  };
  const one = async (column: "id" | "code" | "user_id", value: string): Promise<ShopDevice | null> => {
    const d = await trx
      .selectFrom("shop_device")
      .selectAll()
      .where(column, "=", value)
      .forUpdate()
      .executeTakeFirst();
    return d ? deviceFrom(d) : null;
  };

  return {
    asks: (o) =>
      asSystem(trx, async () => {
        // The same tablet has asked before, and its first code has run out.
        await trx
          .deleteFrom("shop_device")
          .where("secret_hash", "=", o.secretHash)
          .where("roastery_id", "is", null)
          .execute();
        return trx
          .insertInto("shop_device")
          .values({
            kind: o.kind,
            platform: o.platform,
            model: o.model,
            code: o.code,
            code_until: o.codeUntil,
            secret_hash: o.secretHash,
            asked_at: o.at,
          })
          .returning("id")
          .executeTakeFirstOrThrow();
      }),

    byCode: (code) => asSystem(trx, () => one("code", code)),
    get: (id) => asSystem(trx, () => one("id", id)),
    ofUser: (userId) =>
      asSystem(trx, async () => {
        const d = await one("user_id", userId);
        return d?.signedOutAt === null ? d : null;
      }),

    of: (shopId) =>
      asSystem(trx, async () => {
        const rows = await trx
          .selectFrom("shop_device")
          .selectAll()
          .where("roastery_id", "=", shopId)
          .where("signed_out_at", "is", null)
          .orderBy("added_at")
          .execute();
        return rows.map(deviceFrom);
      }),

    add: (id, { shopId, name, by, at }) =>
      asSystem(trx, async () => {
        const { id: userId } = await trx
          .insertInto("auth_user")
          .values({
            id: deviceUser(id),
            name,
            // Nobody can write to it, and no code can be sent there.
            email: `${deviceUser(id)}@devices.invalid`,
            email_verified: false,
            created_at: at,
            updated_at: at,
          })
          .returning("id")
          .executeTakeFirstOrThrow();
        await trx
          .insertInto("roastery_member")
          .values({ roastery_id: shopId, user_id: userId, role: "device", created_at: at })
          .execute();
        // The code has done its work, but the answer to the second tap still finds it for its ten minutes.
        await trx
          .updateTable("shop_device")
          .set({ roastery_id: shopId, user_id: userId, added_by: by, added_at: at })
          .where("id", "=", id)
          .execute();
      }),

    signOut: (id, { by, at }) =>
      asSystem(trx, async () => {
        const { user_id } = await trx
          .updateTable("shop_device")
          .set({ signed_out_at: at, signed_out_by: by, code: null, acts_for: null, acts_until: null })
          .where("id", "=", id)
          .returning("user_id")
          .executeTakeFirstOrThrow();
        // Its sign-in lives for three more days, only for what it has tapped before (`tidyStore`).
        if (user_id) {
          await trx.deleteFrom("device").where("user_id", "=", user_id).execute();
          await closePages(user_id);
        }
      }),

    change: (id, set) =>
      asSystem(trx, async () => {
        const row = Object.fromEntries(
          Object.entries(set)
            .filter(([, value]) => value !== undefined)
            .map(([key, value]) => [COLUMNS[key as keyof typeof COLUMNS], value]),
        ) as Updateable<ShopDeviceTable>;
        if (Object.keys(row).length === 0) return;
        const { user_id } = await trx
          .updateTable("shop_device")
          .set(row)
          .where("id", "=", id)
          .returning("user_id")
          .executeTakeFirstOrThrow();
        // "It is me" is over: nobody stays signed in on the pages of the website that were opened with it.
        if (set.actsFor === null && user_id) await closePages(user_id);
      }),

    rename: (userId, name) =>
      asSystem(trx, async () => {
        await trx.updateTable("auth_user").set({ name }).where("id", "=", userId).execute();
      }),

    ask: ({ deviceId, userId, at, until }) =>
      asSystem(trx, async () => {
        // Somebody else was asked a moment ago: "Mia instead".
        await trx
          .updateTable("its_me")
          .set({ answer: "no", answered_at: at })
          .where("device_id", "=", deviceId)
          .where("answer", "is", null)
          .execute();
        return trx
          .insertInto("its_me")
          .values({ device_id: deviceId, user_id: userId, asked_at: at, until })
          .returning("id")
          .executeTakeFirstOrThrow();
      }),

    asked: (id) =>
      asSystem(trx, async () => {
        const a = await trx
          .selectFrom("its_me")
          .selectAll()
          .where("id", "=", id)
          .forUpdate()
          .executeTakeFirst();
        return a ? askFrom(a) : null;
      }),

    openAsk: (deviceId, now) =>
      asSystem(trx, async () => {
        const a = await trx
          .selectFrom("its_me")
          .selectAll()
          .where("device_id", "=", deviceId)
          .where("answer", "is", null)
          .where("until", ">", now)
          .orderBy("asked_at", "desc")
          .limit(1)
          .forUpdate()
          .executeTakeFirst();
        return a ? askFrom(a) : null;
      }),

    askedSince: (deviceId, since) =>
      asSystem(trx, async () => {
        const { n } = await trx
          .selectFrom("its_me")
          .select((e) => e.fn.countAll<string>().as("n"))
          .where("device_id", "=", deviceId)
          .where("asked_at", ">", since)
          .executeTakeFirstOrThrow();
        return Number(n);
      }),

    askCode: (id, codeHash) =>
      asSystem(trx, async () => {
        await trx.updateTable("its_me").set({ code_hash: codeHash, tries: 0 }).where("id", "=", id).execute();
      }),
    wrongCode: (id) =>
      asSystem(trx, async () => {
        await trx
          .updateTable("its_me")
          .set((e) => ({ tries: e("tries", "+", 1) }))
          .where("id", "=", id)
          .execute();
      }),
    answered: (id, answer, at) =>
      asSystem(trx, async () => {
        await trx.updateTable("its_me").set({ answer, answered_at: at }).where("id", "=", id).execute();
      }),
  };
}
