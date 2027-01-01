import { localTime, type PlainDate, SYSTEM } from "@eightblocks/core";
import { sql } from "kysely";
import { type Scoped, withActor, withLook } from "./actor";
import type { Database } from "./database";
import type { OnePhone } from "./phones";
import { asSystem } from "./roles";

/**
 * A word that is another one as soon as something of this shop has changed. `xmin` is the number of the last change of a row, which the
 * database keeps by itself, so nothing has to be remembered anywhere else. A page that a tablet leaves open asks for its list only when this word is
 * another one. So whatever stands on one of them has to be in here.
 */
export const stampOf = async (trx: Scoped, shopId: string, today: PlainDate): Promise<string> => {
  const { rows } = await sql<{ stamp: string }>`
    select md5(concat_ws('|',
      ${today}::text,
      (select r.xmin::text from roastery r where r.id = ${shopId}),
      (select string_agg(o.xmin::text, '' order by o.id) from orders o where o.roastery_id = ${shopId}
        and (o.status in ('placed', 'scheduled', 'roasted', 'ready', 'expired')
             or o.fulfilled_at > now() - interval '20 hours')),
      -- "Only the Rwanda is roasted", or the order goes on without it: then a bag changes, and its order stays where it is.
      (select count(i.said_roasted_at)::text || coalesce(max(i.said_roasted_at)::text, '') || '-' || coalesce(sum(i.left_out_bags), 0)::text
         from order_item i join orders o on o.id = i.order_id
        where o.roastery_id = ${shopId} and o.status in ('placed', 'scheduled', 'roasted', 'ready', 'expired')),
      -- A question to a customer: there, or answered.
      (select string_agg(c.id::text, '' order by c.id) from order_choice c join orders o on o.id = c.order_id
        where c.chosen is null and o.roastery_id = ${shopId}
          and o.status in ('placed', 'scheduled', 'roasted', 'ready', 'expired')),
      (select string_agg(x.xmin::text, '' order by x.id) from roast x where x.roastery_id = ${shopId} and x.roast_on >= ${today}::date - 2),
      (select sum(('x' || substr(md5(p.xmin::text || p.id::text), 1, 8))::bit(32)::bigint)::text from product p where p.roastery_id = ${shopId}),
      (select sum(('x' || substr(md5(v.xmin::text || v.id::text), 1, 8))::bit(32)::bigint)::text
         from product_variant v join product p on p.id = v.product_id where p.roastery_id = ${shopId}),
      (select string_agg(w.xmin::text, '' order by w.roast_id, w.product_id) from roast_without w join roast x on x.id = w.roast_id
        where x.roastery_id = ${shopId} and x.roast_on >= ${today}::date),
      (select string_agg(a.xmin::text, '' order by a.id) from arrival a where a.roastery_id = ${shopId} and a.ended_at is null),
      (select concat_ws('-', count(*), max(n.created_at), count(n.ended_at), max(n.ended_at)) from shop_note n where n.roastery_id = ${shopId}),
      -- The hours of a day: another one, the week, and days off.
      (select string_agg(d.xmin::text, '' order by d.day) from other_day d where d.roastery_id = ${shopId} and d.day >= ${today}::date),
      (select string_agg(h.xmin::text, '' order by h.id) from pickup_window h where h.roastery_id = ${shopId}),
      (select string_agg(f.id::text, '' order by f.id) from closure f where f.roastery_id = ${shopId} and f.ends_on >= ${today}::date),
      -- A roast that is stopped, or goes on: nobody may hand a bag of it over for one more minute.
      (select string_agg(b.xmin::text, '' order by b.id) from batch_stop b where b.roastery_id = ${shopId}
        and b.stopped_at > now() - interval '30 days'),
      -- What somebody has done about it, and what the customers chose.
      (select concat_ws('-', count(*), max(t.done_at)) from batch_stop_step t where t.roastery_id = ${shopId}),
      (select concat_ws('-', count(*), count(x.choice)) from batch_stop_order x join batch_stop b on b.id = x.batch_stop_id
        where b.roastery_id = ${shopId} and b.stopped_at > now() - interval '30 days'),
      -- A bag that belongs to nobody was taken off the shelf. Its order is over, and only this says so.
      (select concat_ws('-', count(o.off_shelf_at), max(o.off_shelf_at)) from orders o where o.roastery_id = ${shopId}
        and o.created_at > now() - interval '75 days'),
      -- Somebody else picks it up.
      (select concat_ws('-', count(*), max(f.created_at)) from friend_pickup f join orders o on o.id = f.order_id
        where o.roastery_id = ${shopId} and f.ended_at is null and o.status in ('placed', 'scheduled', 'roasted', 'ready', 'expired')),
      (select string_agg(s.xmin::text, '' order by s.id) from shipment s join orders o on o.id = s.order_id
        where o.roastery_id = ${shopId} and s.created_at > now() - interval '14 days'),
      (select string_agg(r.xmin::text, '' order by r.id) from problem_report r join orders o on o.id = r.order_id
        where o.roastery_id = ${shopId} and r.created_at > now() - interval '21 days'),
      (select string_agg(w.xmin::text, '' order by w.id) from wholesale_order w where w.roastery_id = ${shopId}
        and w.status in ('asked', 'placed')),
      (select concat_ws('-', count(l.said_roasted_at), max(l.said_roasted_at)) from wholesale_order_line l
         join wholesale_order w on w.id = l.order_id where w.roastery_id = ${shopId} and w.status = 'placed')
    )) as stamp`.execute(trx);
  return rows[0]?.stamp ?? "";
};

/** The same for what only the team may read: how much of what, weights, the order of the roast, and the ticks at the packing table. */
export const stampOfTeam = async (trx: Scoped, shopId: string): Promise<string> => {
  const { rows } = await sql<{ stamp: string }>`
    select md5(concat_ws('|',
      (select concat_ws('-', count(*), max(b.packed_at)) from packed_bag b where b.roastery_id = ${shopId}),
      (select string_agg(w.xmin::text, '' order by w.roast_id, w.product_id, w.number) from batch_in_work w where w.roastery_id = ${shopId}),
      (select string_agg(b.xmin::text, '' order by b.roast_id, b.coffee_id, b.number) from cafe_batch b where b.roastery_id = ${shopId}),
      (select string_agg(o.xmin::text, '' order by o.place) from roast_order o where o.roastery_id = ${shopId}),
      -- "4 lb more for our own website": whoever stands beside the roaster has to see it before the next batch.
      (select string_agg(e.xmin::text, '' order by e.id) from roast_extra_line e join roast r on r.id = e.roast_id
        where r.roastery_id = ${shopId} and r.status in ('open', 'closed')),
      (select string_agg(l.xmin::text, '' order by l.product_id) from coffee_loss l where l.roastery_id = ${shopId}),
      (select m.xmin::text from roaster_machine m where m.roastery_id = ${shopId}),
      (select concat_ws('-', count(*), max(b.created_at), max(b.corrected_at)) from roast_batch b
        where b.roastery_id = ${shopId} and b.roasted_at > now() - interval '3 days')
    )) as stamp`.execute(trx);
  return rows[0]?.stamp ?? "";
};

/** An iPhone lets us wake an app two or three times an hour. After more than that it listens less, and for all of them. */
const PAUSE_MS = 20 * 60_000;

/** What all shops of this person look like, with their own eyes: weights and batches are for nobody else, not even for us. */
const lookOf = (db: Database, userId: string, now: Date): Promise<string> =>
  withLook(db, { kind: "user", userId }, async (trx) => {
    const shops = await asSystem(trx, () =>
      trx
        .selectFrom("roastery_member as m")
        .innerJoin("roastery as r", "r.id", "m.roastery_id")
        .select(["r.id", "r.timezone"])
        .where("m.user_id", "=", userId)
        .orderBy("r.id")
        .execute(),
    );
    const all: string[] = [];
    for (const s of shops) {
      all.push(await stampOfTeam(trx, s.id));
      all.push(await asSystem(trx, () => stampOf(trx, s.id, localTime(now, s.timezone).day)));
    }
    return all.join("");
  });

/**
 * The phones with one of our widgets whose shops look different from what they were told the last time (roasters 9.4). It notes what they know from
 * now on, so each change wakes a phone once.
 */
export async function teamWidgetsToWake(db: Database, now: Date): Promise<readonly OnePhone[]> {
  const phones = await withLook(db, SYSTEM, (trx) =>
    trx
      .selectFrom("device")
      .select(["id", "user_id", "platform", "push_token as token", "shop_stamp"])
      .where("app", "=", "roaster")
      .where("has_widget", "=", true)
      .where((e) =>
        e.or([e("shop_told_at", "is", null), e("shop_told_at", "<=", new Date(now.getTime() - PAUSE_MS))]),
      )
      .execute(),
  );
  const looks = new Map<string, string>();
  const wakes: OnePhone[] = [];
  for (const { id, platform, token, user_id, shop_stamp } of phones) {
    const look = looks.get(user_id) ?? (await lookOf(db, user_id, now));
    looks.set(user_id, look);
    if (look === shop_stamp) continue;
    await withActor(db, SYSTEM, (trx) =>
      trx.updateTable("device").set({ shop_stamp: look, shop_told_at: now }).where("id", "=", id).execute(),
    );
    wakes.push({ id, platform, token });
  }
  return wakes;
}
