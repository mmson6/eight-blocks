import {
  addDays,
  cupsOfBrew,
  LOOK_BACK_DAYS,
  localTime,
  OUR_TIME_ZONE,
  type PlainDate,
  type ShelfBag,
  type ShelfRecord,
} from "@eightblocks/core";
import { sql } from "kysely";
import type { Scoped } from "./actor";
import { NEVER_CAME, STAYED_IN_THE_SHOP } from "./open-matters";
import { asSystem } from "./roles";
import { partsFrom } from "./stores/orders";

const DAY = 86_400_000;

/** What stands in `shelf_bag` for a coffee somebody bought: one line of an order, and for a set one of its coffees. */
const bagId = (item: string, part: string | null): string => (part ? `${item}:${part}` : item);

/**
 * What some people have at home: what they bought here and have by now, the bags they put on the shelf by hand, and what they said about
 * either. Not what went wrong, and not a roast that nobody should drink. All of them in one go, because each morning asks for
 * everybody with a phone.
 */
export async function loadShelves(
  trx: Scoped,
  userIds: readonly string[],
  now: Date,
): Promise<ReadonlyMap<string, ShelfRecord>> {
  if (userIds.length === 0) return new Map();
  const users = [...userIds];
  const since = new Date(now.getTime() - LOOK_BACK_DAYS * DAY);
  return asSystem(trx, async () => {
    const { rows: lines } = await sql<{
      user_id: string;
      order_id: string;
      id: string;
      product_id: string;
      name: string;
      shop: string;
      grams: number | null;
      made_of: unknown;
      bags: number;
      roasted_on: PlainDate | null;
      had_at: Date;
      timezone: string;
      fulfillment: "pickup" | "shipping";
      again: boolean | null;
    }>`
      select o.user_id, o.id as order_id, i.id, v.product_id, i.name_snapshot as name, r.name as shop, i.grams, i.made_of,
             (i.quantity - coalesce(bad.bags, 0))::int as bags, i.roasted_on, o.fulfilled_at as had_at, r.timezone,
             o.fulfillment,
             case when exists (select 1 from problem_report t where t.order_item_id = i.id and t.reason = 'not_my_taste')
                  then false else a.again end as again
      from orders o
      join order_item i on i.order_id = o.id
      join product_variant v on v.id = i.product_variant_id
      join roastery r on r.id = o.roastery_id
      left join taste_answer a on a.order_item_id = i.id
      left join lateral (select sum(b.bags) as bags from problem_report b
                         where b.order_item_id = i.id and b.status = 'approved' and b.reason <> 'not_my_taste') bad on true
      where o.user_id = any (${users}) and o.status = 'fulfilled' and (not o.is_test or o.is_sample) and not o.is_gift
        and (o.fulfilled_at >= ${since}
             or i.id in (select s.order_item_id from shelf_bag s
                         where s.user_id = any (${users}) and s.state in ('open', 'frozen')))
        and i.quantity > coalesce(bad.bags, 0) and not ${STAYED_IN_THE_SHOP} and not ${NEVER_CAME}
      order by o.fulfilled_at desc, i.id`.execute(trx);
    const rows = await trx
      .selectFrom("shelf_bag")
      .selectAll()
      .where("user_id", "in", users)
      .where((e) => e.or([e("state", "in", ["open", "frozen"]), e("created_at", ">=", since)]))
      .orderBy("created_at", "desc")
      .execute();
    const productIds = [
      ...new Set([
        ...lines.flatMap((l) => [l.product_id, ...partsFrom(l.made_of).map((p) => p.productId)]),
        ...rows.flatMap((r) => r.product_id ?? []),
      ]),
    ];
    const coffees = new Map(
      (productIds.length === 0
        ? []
        : await trx
            .selectFrom("product")
            .select(["id", "best_from_day", "best_until_day"])
            .where("id", "in", productIds)
            .execute()
      ).map((p) => [p.id, p]),
    );
    const orders = [...new Set(lines.map((l) => l.order_id))];
    const stopped =
      orders.length === 0
        ? []
        : await trx
            .selectFrom("batch_stop_order as x")
            .innerJoin("batch_stop as s", "s.id", "x.batch_stop_id")
            .select(["x.order_id", "s.product_id", "s.roasted_on"])
            .where("x.order_id", "in", orders)
            .where("s.kind", "=", "safety")
            .where("s.reopened_at", "is", null)
            .execute();
    const coming = await trx
      .selectFrom("orders")
      .select("user_id")
      .distinct()
      .where("user_id", "in", users)
      .where(sql<boolean>`(not is_test or is_sample)`)
      .where("is_gift", "=", false)
      .where("status", "in", ["placed", "scheduled", "roasted", "ready", "shipped"])
      .execute();
    const answers = await trx
      .selectFrom("taste_profile")
      .select(["user_id", "bag_lasts_days"])
      .where("user_id", "in", users)
      .execute();
    const brews = await trx
      .selectFrom("brew_log")
      .select(["user_id", "coffee_g", "created_at"])
      .where("user_id", "in", users)
      .where("created_at", ">=", since)
      .execute();

    const bestOf = (productId: string | null): ShelfBag["best"] => {
      const p = productId ? coffees.get(productId) : undefined;
      return p?.best_from_day != null && p.best_until_day !== null
        ? { from: p.best_from_day, until: p.best_until_day }
        : null;
    };
    type Row = (typeof rows)[number];
    const said = (row: Row | undefined) => ({
      counted: row ? { cups: Number(row.cups_left), on: row.counted_on } : null,
      state: row?.state ?? ("open" as const),
      frozenOn: row?.frozen_on ?? null,
      frozenDays: row?.frozen_days ?? 0,
      note: row?.note ?? null,
    });
    const shelfOf = (userId: string): ShelfRecord => {
      const mine = lines.filter((l) => l.user_id === userId);
      const touched = rows.filter((r) => r.user_id === userId);
      const timeZone = mine[0]?.timezone ?? OUR_TIME_ZONE;
      const bought = mine.flatMap((l): ShelfBag[] => {
        const parts = partsFrom(l.made_of);
        const each =
          parts.length > 0
            ? parts.map((p) => ({ part: p.productId, coffeeId: p.productId, name: p.name, grams: p.grams }))
            : [{ part: null, coffeeId: l.product_id, name: l.name, grams: l.grams ?? 340 }];
        const here = localTime(l.had_at, l.timezone).day;
        return each
          .filter(
            (c) =>
              !stopped.some(
                (s) =>
                  s.order_id === l.order_id && s.product_id === c.coffeeId && s.roasted_on === l.roasted_on,
              ),
          )
          .map(({ part, coffeeId, name, grams }) => ({
            id: bagId(l.id, part),
            item: l.id,
            coffeeId,
            name,
            shop: l.shop,
            grams: grams * l.bags,
            roastedOn: l.roasted_on ?? addDays(here, -1),
            since: here,
            get: l.fulfillment,
            again: part ? null : l.again,
            best: bestOf(coffeeId),
            ...said(touched.find((r) => r.order_item_id === l.id && r.product_id === coffeeId)),
          }));
      });
      const byHand = touched
        .filter((r) => r.order_item_id === null)
        .map(
          (r): ShelfBag => ({
            id: r.id,
            item: null,
            coffeeId: r.product_id,
            name: r.coffee_name,
            shop: r.roaster_name,
            grams: r.grams,
            roastedOn: r.roasted_on,
            since: localTime(r.created_at, timeZone).day,
            get: "pickup",
            again: r.would_buy_again,
            best: bestOf(r.product_id),
            ...said(r),
          }),
        );
      const brewed = new Map<PlainDate, number>();
      for (const b of brews.filter((x) => x.user_id === userId)) {
        const on = localTime(b.created_at, timeZone).day;
        brewed.set(on, (brewed.get(on) ?? 0) + cupsOfBrew(Number(b.coffee_g)));
      }
      return {
        had: [...bought, ...byHand],
        answer: answers.find((a) => a.user_id === userId)?.bag_lasts_days ?? null,
        brewed,
        onItsWay: coming.some((c) => c.user_id === userId),
        today: localTime(now, timeZone).day,
        timeZone,
      };
    };
    return new Map(users.map((id) => [id, shelfOf(id)]));
  });
}

export async function loadShelf(trx: Scoped, userId: string, now: Date): Promise<ShelfRecord> {
  const shelf = (await loadShelves(trx, [userId], now)).get(userId);
  if (!shelf) throw new Error("Whoever is asked for has a shelf");
  return shelf;
}
