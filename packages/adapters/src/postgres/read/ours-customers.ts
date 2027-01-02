import { localTime, NotFound } from "@eightblocks/core";
import { sql } from "kysely";
import { knownCustomer } from "../customer";
import { isAbout } from "../stopped";
import { makeTx } from "../unit";
import { type OursPageDeps, oursBase } from "./ours-base";
import { briefOf, like, PAYMENTS, type PaymentRow, paymentLine } from "./ours-payments";
import { pointsNow } from "./points";
import { regularsOf } from "./regular";

/** Whoever has bought something, with an account or without one (Web 10.20). */
export function customerPages(deps: OursPageDeps) {
  const { clock, secrets } = deps;
  const { read, rowsOf, oneOf, zoneOf } = oursBase(deps);
  return {
    // ---- 10.20 Customers ---------------------------------------------------------------------------

    customers: (q: string | undefined) =>
      read(async (trx, at) => {
        const words = q?.trim() ?? "";
        const zone = await zoneOf(trx);
        const rows = await rowsOf(
          trx,
          sql<{
            user_id: string | null;
            guest: string | null;
            name: string;
            email: string;
            orders: number;
            last: Date | null;
          }>`
            with paid as (
              select c.id, c.customer_id, c.paid_at from checkout c
              where c.status = 'paid' and c.customer_id is not null
                and exists (select 1 from orders o where o.checkout_id = c.id and o.status <> 'draft' and not o.is_test)
            ),
            who as (${
              words
                ? sql`
                select k.id from customer k left join auth_user u on u.id = k.user_id
                where k.email::text ilike ${like(words)} or u.name ilike ${like(words)}
                union select o.customer_id from orders o where o.number ilike ${like(words)} or o.pickup_name ilike ${like(words)}
                  or o.ship_to ->> 'recipient' ilike ${like(words)}`
                : sql`select customer_id as id from paid group by 1 order by max(paid_at) desc limit 40`
            })
            select k.user_id, x.guest, coalesce(nullif(u.name, ''), n.name, '') as name, lower(k.email::text) as email,
              x.orders, x.last
            from who join customer k on k.id = who.id
            left join auth_user u on u.id = k.user_id
            cross join lateral (
              select count(*)::int as orders, max(p.paid_at) as last, (array_agg(p.id order by p.paid_at desc))[1] as guest
              from paid p where p.customer_id = k.id) x
            left join lateral (
              select coalesce(o.pickup_name, o.ship_to ->> 'recipient') as name from orders o
              where o.customer_id = k.id and o.status <> 'draft' and not o.is_test order by o.placed_at desc limit 1) n on true
            where x.orders > 0 or k.user_id is not null
            order by last desc nulls last, email limit 40`,
        );
        const people = rows.map((r) => ({
          id: r.user_id ?? `guest-${r.guest}`,
          name: r.name,
          email: r.email,
          hasAccount: r.user_id !== null,
          orders: r.orders,
          lastOn: r.last ? localTime(r.last, zone).day : null,
        }));
        return { today: localTime(at, zone).day, people };
      }),

    customer: (id: string) =>
      read(async (trx, at) => {
        const tx = makeTx(trx, { kind: "system" }, clock, secrets);
        const person = await tx.ourCustomers.person(id);
        if (!person) throw new NotFound("customer");
        const zone = await zoneOf(trx);
        const user = person.userId
          ? await trx
              .selectFrom("auth_user")
              .select(["name", "created_at"])
              .where("id", "=", person.userId)
              .executeTakeFirstOrThrow()
          : null;
        const isTheirs = sql`p.customer_id = ${knownCustomer(person)}`;
        const payments = await rowsOf(
          trx,
          sql<PaymentRow>`select * from ${PAYMENTS} p where ${isTheirs} order by p.paid_at desc limit 20`,
        );
        const sums = await oneOf(
          trx,
          sql<{ n: number; cents: number; first: Date | null }>`
            select count(*)::int as n, coalesce(sum(total_cents), 0) as cents, min(paid_at) as first
            from ${PAYMENTS} p where ${isTheirs}`,
        );
        const back = await oneOf(
          trx,
          sql<{ cents: number }>`
            select coalesce(sum(f.amount_cents), 0) as cents from refund f join orders o on o.id = f.order_id
            join ${PAYMENTS} p on p.id = o.checkout_id where ${isTheirs}`,
        );
        const ways = person.userId
          ? await rowsOf(
              trx,
              sql<{ way: "google" | "apple" | "passkey" }>`
                select distinct provider_id as way from auth_account
                where user_id = ${person.userId} and provider_id in ('google', 'apple')
                union select 'passkey' where exists (select 1 from auth_passkey where user_id = ${person.userId})`,
            )
          : [];
        const brought = await rowsOf(
          trx,
          sql<{ shop: string; by: "platform" | "roastery" }>`
            select shop, by from (
              select distinct on (r.id) r.name as shop, o.acquisition as by
              from orders o join ${PAYMENTS} p on p.id = o.checkout_id join roastery r on r.id = o.roastery_id
              where ${isTheirs} and o.status <> 'draft' order by r.id, o.placed_at) x
            order by shop`,
        );
        const stop = await trx
          .selectFrom("account_stop as s")
          .select(["s.stopped_at", "s.stopped_by", "s.because"])
          .where(isAbout(person, secrets))
          .executeTakeFirst();
        const worksAt = person.userId
          ? await trx
              .selectFrom("roastery_member as m")
              .innerJoin("roastery as r", "r.id", "m.roastery_id")
              .select(["r.slug", "r.name", "m.role"])
              .where("m.user_id", "=", person.userId)
              .where("m.role", "!=", "device")
              .orderBy("r.name")
              .execute()
          : [];
        const bounced = await trx
          .selectFrom("message_sent")
          .select("id")
          .where("recipient", "=", person.email)
          .where("bounced_at", "is not", null)
          .limit(1)
          .executeTakeFirst();
        const about = await briefOf(deps, trx, person, zone);
        const first =
          user?.created_at && sums.first && user.created_at > sums.first
            ? sums.first
            : (user?.created_at ?? sums.first);
        return {
          id,
          name: user?.name || payments[0]?.name || "",
          email: person.email,
          hasAccount: person.userId !== null,
          since: first ? localTime(first, zone).day : null,
          today: localTime(at, zone).day,
          timeZone: zone,
          signsInWith: person.userId ? (["code", ...ways.map((w) => w.way)] as const) : [],
          points: person.userId ? await pointsNow(trx, person.userId, at) : null,
          reports: { last90: about.reports, refunded: about.refunded },
          broughtBy: brought,
          spent: sums.cents - back.cents,
          emailFails: bounced !== undefined,
          stop: stop ? { at: stop.stopped_at, by: stop.stopped_by, because: stop.because } : null,
          worksAt,
          orders: payments.map(paymentLine),
          ordersInAll: sums.n,
          regular: person.userId ? await regularsOf(trx, person.userId) : [],
        };
      }),
  };
}
