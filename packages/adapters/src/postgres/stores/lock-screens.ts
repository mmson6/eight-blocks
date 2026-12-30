import type { LiveCardRecord, LivePhone, LockScreens } from "@eightblocks/core";
import { type RawBuilder, sql } from "kysely";
import type { Scoped } from "../actor";
import { phoneTopics } from "../phones";
import { asSystem } from "../roles";

/** A phone that has our app, and on which a card can begin while the app is closed. */
const CAN_BEGIN = (of: "d" | "g") =>
  sql`(${sql.ref(`${of}.platform`)} = 'android' or ${sql.ref(`${of}.live_token`)} is not null)`;
/** Bought from the ready bags, and at least one of them is there. Of one that nobody can find, the lock screen says nothing. */
const FROM_THE_SHELF = sql`(o.status = 'placed' and o.roast_id is null and o.change_until is null
  and exists (select 1 from order_item i where i.order_id = o.id and i.roasted_on is not null and i.quantity > 0))`;
/** The switch for the lock screen (App 8.17). It is on until somebody switches it off. */
const WANTS = (user: RawBuilder<unknown>) =>
  sql<boolean>`not exists (select 1 from message_preference m where m.user_id = ${user} and m.channel = 'push'
                             and m.topic = 'lock_screen' and not m.enabled)`;
const HAS_A_PHONE = sql`(
  exists (select 1 from device d where d.user_id = o.user_id and d.app = 'customer' and ${CAN_BEGIN("d")}
            and ${WANTS(sql`d.user_id`)})
  or exists (select 1 from guest_phone g where g.checkout_id = o.checkout_id and ${CAN_BEGIN("g")}))`;

/**
 * Something about these orders has changed, and one of them stands on a lock screen (App C.1), or could begin there. Our worker looks what is
 * true now. Most people have no such phone, and then nothing is written. `orders`: a list of ids, or a query for them.
 */
export async function tellLockScreens(trx: Scoped, orders: RawBuilder<unknown>, at: Date): Promise<void> {
  await asSystem(trx, async () => {
    await sql`
      insert into outbox (kind, payload, available_at, created_at)
      select 'live', jsonb_build_object('about', jsonb_build_object('orderId', o.id)), ${at}, ${at}
      from orders o
      where o.id in (${orders}) and (not o.is_test or o.is_sample)
        and (exists (select 1 from live_order l where l.order_id = o.id and l.ended_at is null)
             or (o.fulfillment = 'pickup' and o.status in ('ready', 'placed') and ${HAS_A_PHONE}))`.execute(
      trx,
    );
    // The same for a card in a wallet (App 5.10). It hears of everything, also on the days before.
    await sql`
      insert into outbox (kind, payload, available_at, created_at)
      select 'wallet', jsonb_build_object('about', jsonb_build_object('orderId', x.id)), ${at}, ${at}
      from (select distinct w.order_id as id from wallet_card w where w.order_id in (${orders})) x`.execute(
      trx,
    );
  });
}
/**
 * Our widgets show the next pickup and the next roast. An iPhone wakes them two or three times an hour, so one message is enough for everything
 * that happens in the same moment.
 */
export async function wakeWidgets(trx: Scoped, orders: RawBuilder<unknown>, at: Date): Promise<void> {
  await asSystem(trx, async () => {
    await sql`
      insert into outbox (kind, payload, available_at, created_at)
      select distinct 'widgets', jsonb_build_object('about', jsonb_build_object('userId', d.user_id)), ${at}::timestamptz, ${at}::timestamptz
      from orders o join device d on d.user_id = o.user_id
      where o.id in (${orders}) and d.has_widget and d.app = 'customer'
        and not exists (select 1 from outbox w where w.kind = 'widgets' and w.delivered_at is null
                          and w.payload -> 'about' ->> 'userId' = d.user_id)`.execute(trx);
  });
}
/**
 * The door of a shop: its hours, its days off, its address, or its note for whoever picks up. "Open until 3:00 pm" on a lock screen or in a
 * wallet is wrong now. A bag for which nobody came waits seven days longer, so its card is still there, too.
 */
export async function tellScreensOfShop(trx: Scoped, shopId: string, at: Date): Promise<void> {
  const orders = sql`select x.id from orders x where x.roastery_id = ${shopId} and x.fulfillment = 'pickup'
                       and (x.status in ('placed', 'scheduled', 'roasted', 'ready')
                            or (x.status = 'expired' and x.hold_until >= ${at}::date - 9))`;
  await tellLockScreens(trx, orders, at);
  await wakeWidgets(trx, orders, at);
}
export const theseOrders = (ids: readonly string[]): RawBuilder<unknown> =>
  sql`select unnest(${ids}::uuid[])`;

/** The order on the lock screen (`use-cases/orders/lock-screen.ts`). Nobody reads it but our server. */
export function lockScreenStore(trx: Scoped): LockScreens {
  const cards = async (where: RawBuilder<unknown>): Promise<LiveCardRecord[]> => {
    const { rows } = await sql<{
      id: string;
      order_id: string;
      platform: "ios" | "android";
      token: string | null;
      said: string | null;
      created_at: Date;
      ended_how: LiveCardRecord["endedHow"];
      phone_id: string | null;
      is_guest: boolean;
      push_token: string | null;
      live_token: string | null;
      wants: boolean;
    }>`
      select l.id, l.order_id, l.platform, l.token, l.said, l.created_at, l.ended_how, coalesce(d.id, g.id) as phone_id,
             g.id is not null as is_guest, coalesce(d.push_token, g.push_token) as push_token,
             coalesce(d.live_token, g.live_token) as live_token, ${WANTS(sql`d.user_id`)} as wants
      from live_order l left join device d on d.id = l.device_id left join guest_phone g on g.id = l.guest_phone_id
      where ${where} order by l.created_at, l.id`.execute(trx);
    return rows.map((c) => ({
      id: c.id,
      orderId: c.order_id,
      platform: c.platform,
      token: c.token,
      said: c.said,
      begunAt: c.created_at,
      endedHow: c.ended_how,
      phone:
        c.phone_id && c.push_token
          ? {
              id: c.phone_id,
              isGuest: c.is_guest,
              platform: c.platform,
              token: c.push_token,
              liveToken: c.live_token,
              wants: c.wants,
            }
          : null,
    }));
  };
  const phoneColumns = (phone: Pick<LivePhone, "id" | "isGuest">) => ({
    device_id: phone.isGuest ? null : phone.id,
    guest_phone_id: phone.isGuest ? phone.id : null,
  });

  const phonesOf: LockScreens["phonesOf"] = ({ checkoutId, person: { userId } }) =>
    asSystem(trx, async () => {
      const wants =
        userId !== null && (await phoneTopics(trx, userId)).some((t) => t.topic === "lock_screen" && t.on);
      const { rows } = await sql<{
        id: string;
        is_guest: boolean;
        platform: "ios" | "android";
        push_token: string;
        live_token: string | null;
      }>`
        select id, false as is_guest, platform, push_token, live_token, created_at from device
          where user_id = ${userId} and app = 'customer'
        union all
        select g.id, true, g.platform, g.push_token, g.live_token, g.created_at from guest_phone g
          where g.checkout_id = ${checkoutId}
            and not exists (select 1 from device d where d.user_id = ${userId} and d.push_token = g.push_token)
        order by created_at, id`.execute(trx);
      return rows.map((p) => ({
        id: p.id,
        isGuest: p.is_guest,
        platform: p.platform,
        token: p.push_token,
        liveToken: p.live_token,
        wants: p.is_guest || wants,
      }));
    });

  return {
    phonesOf,

    cardsOn: (orderId, day) => asSystem(trx, () => cards(sql`l.order_id = ${orderId} and l.day = ${day}`)),

    begin: ({ orderId, day, phone, at }) =>
      asSystem(trx, async () => {
        const row = await trx
          .insertInto("live_order")
          .values({
            order_id: orderId,
            day,
            platform: phone.platform,
            ...phoneColumns(phone),
            turns_at: at,
            created_at: at,
          })
          .onConflict((c) => c.doNothing())
          .returning("id")
          .executeTakeFirst();
        if (!row) return null;
        return (await cards(sql`l.id = ${row.id}`))[0] ?? null;
      }),

    reopen: (orderId, day, at) =>
      asSystem(trx, async () => {
        await trx
          .updateTable("live_order")
          .set((e) => ({
            ended_at: null,
            ended_how: null,
            turns_at: at,
            // One that is still on its way off the screen simply stays.
            created_at: e.case().when("said", "is", null).then(at).else(e.ref("created_at")).end(),
          }))
          .where("order_id", "=", orderId)
          .where("day", "=", day)
          .where("ended_at", "is not", null)
          // Without a phone and without an address there is nothing left to send it to.
          .where((e) => e.or([e("device_id", "is not", null), e("guest_phone_id", "is not", null)]))
          .execute();
      }),

    keepToken: ({ orderId, day, phoneToken, token, at }) =>
      asSystem(trx, async () => {
        const [phone] = phoneToken
          ? (
              await sql<{ id: string; is_guest: boolean }>`
                select d.id, false as is_guest from device d join orders o on o.user_id = d.user_id
                  where o.id = ${orderId} and d.push_token = ${phoneToken} and d.app = 'customer'
                union all
                select g.id, true from guest_phone g join orders o on o.checkout_id = g.checkout_id
                  where o.id = ${orderId} and g.push_token = ${phoneToken}
                limit 1`.execute(trx)
            ).rows
          : [];
        // The address of a card belongs to one card. A phone may show another order in it by now.
        await trx
          .updateTable("live_order")
          .set({ ended_at: at, ended_how: "gone" })
          .where("token", "=", token)
          .where("ended_at", "is", null)
          .where((e) => e.or([e("order_id", "<>", orderId), e("day", "<>", day)]))
          .execute();
        const mine = await trx
          .updateTable("live_order")
          .set({ token, ended_at: null, ended_how: null, turns_at: at })
          .where("order_id", "=", orderId)
          .where("day", "=", day)
          .where((e) =>
            phone
              ? e(phone.is_guest ? "guest_phone_id" : "device_id", "=", phone.id)
              : e.and([e("token", "=", token), e("ended_at", "is", null)]),
          )
          .executeTakeFirst();
        if (mine.numUpdatedRows > 0n) return;
        await trx
          .insertInto("live_order")
          .values({
            order_id: orderId,
            day,
            platform: "ios",
            ...(phone ? phoneColumns({ id: phone.id, isGuest: phone.is_guest }) : {}),
            token,
            // It stands there already: the phone has begun it by itself.
            said: "by the phone",
            turns_at: at,
            created_at: at,
          })
          .execute();
      }),

    said: (id, { said, turns, at }) =>
      asSystem(trx, async () => {
        await trx
          .updateTable("live_order")
          .set({ said, turns_at: turns, ...(at ? { created_at: at, token: null } : {}) })
          .where("id", "=", id)
          .where("ended_at", "is", null)
          .execute();
      }),

    end: (id, how, at) =>
      asSystem(trx, async () => {
        await trx
          .updateTable("live_order")
          .set((e) => ({
            ended_at: e.fn.coalesce("ended_at", e.val(at)),
            ended_how: e.fn.coalesce("ended_how", e.val(how)),
            said: null,
            token: null,
            turns_at: null,
          }))
          .where("id", "=", id)
          .execute();
      }),

    notToday: (order, day, at) =>
      asSystem(trx, async () => {
        const phones = await phonesOf(order);
        if (phones.length > 0)
          await trx
            .insertInto("live_order")
            .values(
              phones.map((p) => ({
                order_id: order.id,
                day,
                platform: p.platform,
                ...phoneColumns(p),
                created_at: at,
                ended_at: at,
                ended_how: "not_today" as const,
              })),
            )
            .onConflict((c) => c.doNothing())
            .execute();
        // Those that stand on a screen keep their address: the worker takes them away.
        await trx
          .updateTable("live_order")
          .set({ ended_at: at, ended_how: "not_today", turns_at: at })
          .where("order_id", "=", order.id)
          .where("day", "=", day)
          .execute();
        await tellLockScreens(trx, theseOrders([order.id]), at);
      }),

    lookAgain: (userId, at) =>
      tellLockScreens(
        trx,
        sql`select o.id from orders o where o.user_id = ${userId} and o.fulfillment = 'pickup'
              and o.status in ('ready', 'placed')`,
        at,
      ),

    numbersOf: ({ userId, checkoutIds, now }) =>
      asSystem(trx, async () => {
        const { rows } = await sql<{ number: string }>`
          select o.number from orders o join roastery r on r.id = o.roastery_id
          where ((o.user_id = ${userId} and ${WANTS(sql`o.user_id`)}) or o.checkout_id = any(${checkoutIds}::uuid[]))
            and o.fulfillment = 'pickup' and (not o.is_test or o.is_sample)
            and (o.status = 'ready' or ${FROM_THE_SHELF}
                 or exists (select 1 from live_order l where l.order_id = o.id and l.ended_at is null
                              and l.day = (${now}::timestamptz at time zone r.timezone)::date))
          order by o.placed_at, o.number limit 20`.execute(trx);
        return rows.map((o) => o.number);
      }),

    due: (now) =>
      asSystem(trx, async () => {
        const { rows } = await sql<{ id: string }>`
          select distinct l.order_id as id from live_order l
          where l.turns_at <= ${now} and (l.ended_at is null or l.said is not null)
          union
          select o.id from orders o join roastery r on r.id = o.roastery_id
          where o.fulfillment = 'pickup' and (not o.is_test or o.is_sample)
            and (o.status = 'ready' or ${FROM_THE_SHELF})
            and (${now}::timestamptz at time zone r.timezone)::time >= '07:00'
            and (o.hold_until = (${now}::timestamptz at time zone r.timezone)::date
                 or (coalesce(o.ready_at, o.placed_at) > ${now}::timestamptz - interval '5 days'
                     and not exists (select 1 from live_order l where l.order_id = o.id)))
            and not exists (select 1 from live_order l where l.order_id = o.id
                              and l.day = (${now}::timestamptz at time zone r.timezone)::date)
            and ${HAS_A_PHONE}`.execute(trx);
        return rows.map((r) => r.id);
      }),

    keepGuest: ({ checkoutId, platform, token, liveToken, at }) =>
      asSystem(trx, async () => {
        const row = { platform, live_token: liveToken, last_seen_at: at };
        await trx
          .insertInto("guest_phone")
          .values({ checkout_id: checkoutId, push_token: token, created_at: at, ...row })
          .onConflict((c) => c.columns(["checkout_id", "push_token"]).doUpdateSet(row))
          .execute();
      }),
  };
}
