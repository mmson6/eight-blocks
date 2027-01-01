import { type ArrivalRecord, type Arrivals, isFor, KEEP_AFTER_HOLD_DAYS, NotFound } from "@eightblocks/core";
import { sql } from "kysely";
import type { Scoped } from "../actor";
import { asSystem } from "../roles";
import { tabletsAtTheCounter, teamPhones } from "../team-phones";
import { tellLockScreens } from "./lock-screens";

/** A page in a browser says every half minute that it is still there. */
const BROWSER_MS = 75_000;

/** Who stands at a counter (`use-cases/orders/arrivals.ts`). Nobody reads it but our server. */
export function arrivalStore(trx: Scoped, now: () => Date): Arrivals {
  /** The lock screen says it, too: "They saw it", "Say your name". */
  const tell = (id: string) =>
    tellLockScreens(trx, sql`select x.order_id from arrival_order x where x.arrival_id = ${id}`, now());
  const load = async (id: string): Promise<ArrivalRecord> => {
    const a = await trx.selectFrom("arrival").selectAll().where("id", "=", id).executeTakeFirst();
    if (!a) throw new NotFound("arrival");
    const orders = await trx
      .selectFrom("arrival_order as x")
      .innerJoin("orders as o", "o.id", "x.order_id")
      .select("o.id")
      .where("x.arrival_id", "=", id)
      .orderBy("o.placed_at")
      .orderBy("o.number")
      .execute();
    return {
      id: a.id,
      shopId: a.roastery_id,
      person: a.person,
      kind: a.kind,
      rangAt: a.rang_at,
      seenAt: a.seen_at,
      opensAt: a.opens_at,
      endedAt: a.ended_at,
      endedHow: a.ended_how,
      orderIds: orders.map((o) => o.id),
    };
  };
  const loadAll = async (ids: readonly { readonly id: string }[]): Promise<ArrivalRecord[]> => {
    const all: ArrivalRecord[] = [];
    for (const { id } of ids) all.push(await load(id));
    return all;
  };
  const addOrders = async (id: string, orderIds: readonly string[]) => {
    await trx
      .insertInto("arrival_order")
      .values(orderIds.map((order_id) => ({ arrival_id: id, order_id })))
      .onConflict((c) => c.doNothing())
      .execute();
  };

  return {
    openOf: (shopId, person) =>
      asSystem(trx, async () => {
        const a = await trx
          .selectFrom("arrival")
          .select("id")
          .where("roastery_id", "=", shopId)
          .where("person", "=", person)
          .where("ended_at", "is", null)
          .forUpdate()
          .executeTakeFirst();
        return a ? load(a.id) : null;
      }),

    openWith: (orderId) =>
      asSystem(trx, async () => {
        const a = await trx
          .selectFrom("arrival as a")
          .innerJoin("arrival_order as x", "x.arrival_id", "a.id")
          .select("a.id")
          .where("x.order_id", "=", orderId)
          .where("a.ended_at", "is", null)
          .orderBy("a.rang_at", "desc")
          .limit(1)
          .forUpdate("a")
          .executeTakeFirst();
        return a ? load(a.id) : null;
      }),

    get: (id) =>
      asSystem(trx, async () => {
        await trx.selectFrom("arrival").select("id").where("id", "=", id).forUpdate().executeTakeFirst();
        return load(id);
      }),

    lastOf: (orderId) =>
      asSystem(trx, async () => {
        const a = await trx
          .selectFrom("arrival as a")
          .innerJoin("arrival_order as x", "x.arrival_id", "a.id")
          .select("a.id")
          .where("x.order_id", "=", orderId)
          .orderBy("a.rang_at", "desc")
          .limit(1)
          .executeTakeFirst();
        return a ? load(a.id) : null;
      }),

    begin: ({ shopId, person, kind, orderIds, at }) =>
      asSystem(trx, async () => {
        const { id } = await trx
          .insertInto("arrival")
          .values({ roastery_id: shopId, person, kind, rang_at: at, rings_at: [at] })
          .returning("id")
          .executeTakeFirstOrThrow();
        await addOrders(id, orderIds);
        await tell(id);
        return load(id);
      }),

    again: (id, { kind, orderIds, at }) =>
      asSystem(trx, async () => {
        await trx
          .updateTable("arrival")
          .set({
            kind,
            rang_at: at,
            rings_at: sql<Date[]>`rings_at || ${at}::timestamptz`,
            seen_at: null,
            seen_by: null,
            opens_at: null,
          })
          .where("id", "=", id)
          .execute();
        await addOrders(id, orderIds);
        await tell(id);
      }),

    seen: (id, { by, at, opensAt }) =>
      asSystem(trx, async () => {
        await trx
          .updateTable("arrival")
          .set({ seen_at: at, seen_by: by, opens_at: opensAt ?? null })
          .where("id", "=", id)
          .where("ended_at", "is", null)
          .execute();
        await tell(id);
      }),

    end: (id, how, at) =>
      asSystem(trx, async () => {
        await trx
          .updateTable("arrival")
          .set({ ended_at: at, ended_how: how })
          .where("id", "=", id)
          .where("ended_at", "is", null)
          .execute();
        await tell(id);
      }),

    openAt: (shopId) =>
      asSystem(trx, async () =>
        loadAll(
          await trx
            .selectFrom("arrival")
            .select("id")
            .where("roastery_id", "=", shopId)
            .where("ended_at", "is", null)
            .orderBy("rang_at")
            .forUpdate()
            .execute(),
        ),
      ),

    bagsOf: ({ id, shop, person }) =>
      asSystem(trx, async () => {
        const { rows } = await sql<{ id: string; number: string }>`
          select o.id, o.number from orders o join checkout c on c.id = o.checkout_id left join auth_user u on u.id = c.user_id
          where o.roastery_id = ${shop.id} and o.fulfillment = 'pickup'
            and (o.id = ${id}
                 or o.user_id = ${person.userId}
                 or lower(coalesce(c.guest_email, u.email)) = ${person.email?.toLowerCase() ?? null})
            and (o.status = 'ready'
                 or (o.status = 'placed' and o.change_until is null and not o.waits_for_address)
                 or (o.status = 'expired' and o.hold_until >= current_date - ${KEEP_AFTER_HOLD_DAYS + 2}::int))
            and not exists (select 1 from friend_pickup f where f.order_id = o.id and f.ended_at is null and o.id <> ${id})
          order by o.placed_at, o.number`.execute(trx);
        return rows;
      }),

    ringsSince: (orderId, since) =>
      asSystem(trx, async () => {
        const { rows } = await sql<{ n: number }>`
          select count(*)::int as n from arrival a join arrival_order x on x.arrival_id = a.id, unnest(a.rings_at) as rang
          where x.order_id = ${orderId} and rang > ${since}`.execute(trx);
        return rows[0]?.n ?? 0;
      }),

    screens: (shopId, now) =>
      asSystem(trx, async () => {
        const browsers = await trx
          .selectFrom("browser_page")
          .select("session_id")
          .where("roastery_id", "=", shopId)
          .where("can_ring", "=", true)
          .where("seen_at", ">", new Date(now.getTime() - BROWSER_MS))
          .execute();
        const phones = await teamPhones(trx, shopId, "here", now);
        return {
          tablets: (await tabletsAtTheCounter(trx, shopId, now)).filter((t) => t.canBeHeard).length,
          phones: phones.filter((p) => p.wants && !p.onVacation && !p.isOffToday && isFor("counter", p.role))
            .length,
          browsers: browsers.length,
        };
      }),

    count: (shopId, day, what) =>
      asSystem(trx, async () => {
        const [rings, answered, seconds] = what === "ring" ? [1, 0, 0] : [0, 1, what.seconds];
        await sql`
          insert into arrival_day (roastery_id, day, rings, answered, seconds)
          values (${shopId}, ${day}, ${rings}, ${answered}, ${seconds})
          on conflict (roastery_id, day) do update set
            rings = arrival_day.rings + excluded.rings, answered = arrival_day.answered + excluded.answered,
            seconds = arrival_day.seconds + excluded.seconds,
            silent = case when excluded.answered > 0 then 0 else arrival_day.silent end`.execute(trx);
      }),

    silence: (shopId, day) =>
      asSystem(trx, async () => {
        const { rows } = await sql<{ silent: number }>`
          insert into arrival_day (roastery_id, day, silent) values (${shopId}, ${day}, 1)
          on conflict (roastery_id, day) do update set silent = arrival_day.silent + 1 returning silent`.execute(
          trx,
        );
        return rows[0]?.silent ?? 1;
      }),

    olderThan: (at) =>
      asSystem(trx, () =>
        trx
          .selectFrom("arrival")
          .select("id")
          .where("ended_at", "is", null)
          .where("rang_at", "<=", at)
          .orderBy("rang_at")
          .execute(),
      ),

    forget: (before) =>
      asSystem(trx, async () => {
        const gone = await trx.deleteFrom("arrival").where("rang_at", "<", before).executeTakeFirst();
        return Number(gone.numDeletedRows);
      }),
  };
}
