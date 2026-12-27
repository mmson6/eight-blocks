import type { NewsRecord, ShopWords } from "@eightblocks/core";
import { sql } from "kysely";
import type { Scoped } from "../actor";
import { asSystem } from "../roles";

const NEWS = sql`
  a.id, a.roastery_id as "shopId", a.about, a.product_id as "coffeeId", a.body, a.sent_at as "writtenAt",
  a.goes_out_on as "goesOutOn", a.went_out_at as "wentOutAt", a.sent_to as people`;

/** A few words of a shop to its followers (Web 13.2). */
export function shopWordStore(trx: Scoped): ShopWords {
  const rowsOf = (query: ReturnType<typeof sql<NewsRecord>>): Promise<NewsRecord[]> =>
    asSystem(trx, async () => (await query.execute(trx)).rows);
  return {
    ofShop: (shopId) =>
      rowsOf(sql<NewsRecord>`
        select ${NEWS} from announcement a where a.roastery_id = ${shopId} order by a.sent_at desc limit 50`),

    add: (n) =>
      asSystem(trx, async () => {
        // Two windows at the same moment wait for each other, and the third one is not taken (`two_a_month`).
        await sql`select pg_advisory_xact_lock(hashtextextended('announcement ' || ${n.shopId}, 0))`.execute(
          trx,
        );
        const { rows } = await sql<{ id: string }>`
          insert into announcement (roastery_id, about, product_id, body, written_by, sent_at, goes_out_on)
          select ${n.shopId}, ${n.about}, ${n.coffeeId}::uuid, ${n.body}, ${n.writtenBy}, ${n.writtenAt}, ${n.goesOutOn}
          where (select count(*) from announcement a
                 where a.roastery_id = ${n.shopId} and a.sent_at > ${n.writtenAt}::timestamptz - interval '30 days') < 2
          returning id`.execute(trx);
        return rows.length === 1;
      }),

    takeBack: (shopId, id) =>
      asSystem(trx, async () => {
        const gone = await trx
          .deleteFrom("announcement")
          .where("id", "=", id)
          .where("roastery_id", "=", shopId)
          .where("went_out_at", "is", null)
          .returning("id")
          .executeTakeFirst();
        return gone !== undefined;
      }),

    toTell: (marketId, from, until) =>
      rowsOf(sql<NewsRecord>`
        select ${NEWS} from announcement a join roastery r on r.id = a.roastery_id
        where r.market_id = ${marketId} and r.takes_orders and a.goes_out_on between ${from} and ${until}
        order by a.sent_at`),

    wentOut: (id, people, at) =>
      asSystem(trx, async () => {
        await sql`update announcement set went_out_at = coalesce(went_out_at, ${at}), sent_to = sent_to + ${people}
                  where id = ${id}`.execute(trx);
      }),
  };
}
