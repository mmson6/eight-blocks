import { cupsIn, type InList, type PlainDate, runsOut, shelfNow, type Who } from "@eightblocks/core";
import { sql } from "kysely";
import type { Scoped } from "../actor";
import { loadShelf } from "../home-shelf";
import { looksOf, PLAIN } from "../looks";
import { NEVER_CAME, STAYED_IN_THE_SHOP } from "../open-matters";
import { stepsFrom } from "../stores/catalog";
import { tasteAnswers } from "./taste";

// The shelf at home (App 6.1 to 6.15), and what it means for today (App 2.1, 2.4, 2.6).

/** What the page of the shelf takes from the pages of the shop, so both show the same menu. */
interface Shop<Card> {
  readonly now: () => Date;
  readonly fileUrl: (key: string) => string;
  readonly menuOf: (
    trx: Scoped,
    o: { readonly market: { readonly id: string }; readonly from: null; readonly who: Who },
  ) => Promise<InList[]>;
  readonly card: (c: InList) => Card;
  readonly howItComes: (
    trx: Scoped,
    today: PlainDate,
  ) => Promise<{ readonly now: Date; readonly holidays: readonly PlainDate[] }>;
  /** Until when somebody is behind the counter, if a bag is ready there and they pick up. */
  readonly openUntil: (c: InList) => string | null;
}

export async function readHomeShelf<Card>(trx: Scoped, userId: string, shop: Shop<Card>) {
  const now = shop.now();
  const shelf = await loadShelf(trx, userId, now);
  const at = shelfNow({ ...shelf, bags: shelf.had });
  const here = shelf.had.filter((b) => at.bags.has(b.id));
  const byHand = shelf.had.filter((b) => b.item === null && b.state !== "taken_off");
  const ids = [...new Set([...here, ...byHand].flatMap((b) => b.coffeeId ?? []))];
  const items = [...new Set(here.flatMap((b) => b.item ?? []))];

  const pages =
    ids.length === 0
      ? []
      : await trx
          .selectFrom("product as p")
          .innerJoin("roastery as r", "r.id", "p.roastery_id")
          .innerJoin("market as m", "m.id", "r.market_id")
          .select([
            "p.id",
            "p.slug as coffee",
            "p.status",
            "r.slug as shop",
            "r.status as shop_status",
            "m.slug as market",
            "m.id as market_id",
          ])
          .where("p.id", "in", ids)
          .execute();
  const menu: InList[] = [];
  for (const id of new Set(pages.map((p) => p.market_id)))
    menu.push(...(await shop.menuOf(trx, { market: { id }, from: null, who: { kind: "user", userId } })));
  const looks = await looksOf(trx, ids);
  const lines =
    items.length === 0
      ? []
      : await trx
          .selectFrom("order_item as i")
          .innerJoin("orders as o", "o.id", "i.order_id")
          .select([
            "i.id",
            "o.number",
            "i.product_variant_id as variantId",
            "i.size_snapshot as size",
            "i.grind",
            "i.quantity",
            "i.unit_price_cents as cents",
            "o.fulfillment as get",
          ])
          .where("i.id", "in", items)
          .execute();
  const opinions =
    ids.length === 0
      ? []
      : await trx
          .selectFrom("taste_answer")
          .select(["product_id", "again", "note"])
          .where("user_id", "=", userId)
          .where("product_id", "in", ids)
          .orderBy("answered_at", "desc")
          .execute();
  const recipes =
    ids.length === 0
      ? []
      : await trx
          .selectFrom("brew_recipe")
          .selectAll()
          .where("product_id", "in", ids)
          .orderBy(sql`case method when 'v60' then 0 when 'espresso' then 1 when 'drip' then 2 else 3 end`)
          .execute();
  const brews = await trx
    .selectFrom("brew_log as b")
    .innerJoin("shelf_bag as s", "s.id", "b.shelf_bag_id")
    .select(["s.id as row", "s.order_item_id as item", "s.product_id as coffeeId", "b.method", "b.verdict"])
    .where("b.user_id", "=", userId)
    .orderBy("b.created_at", "desc")
    .limit(100)
    .execute();
  const tried = await sql<{ n: number }>`
    select count(distinct v.product_id)::int as n
    from orders o
    join order_item i on i.order_id = o.id
    join product_variant v on v.id = i.product_variant_id
    left join lateral (select sum(b.bags) as bags from problem_report b
                       where b.order_item_id = i.id and b.status = 'approved' and b.reason <> 'not_my_taste') bad on true
    where o.user_id = ${userId} and o.status in ('fulfilled', 'refunded') and o.fulfilled_at is not null
      and (not o.is_test or o.is_sample) and not o.is_gift and i.quantity > coalesce(bad.bags, 0)
      and not ${STAYED_IN_THE_SHOP} and not ${NEVER_CAME}`.execute(trx);

  const lookOf = (id: string | null) => {
    const { color, cut } = (id ? looks.get(id) : undefined) ?? PLAIN;
    return { color, bag: cut ? shop.fileUrl(cut) : null };
  };
  const next = runsOut({ ...shelf, menu, how: await shop.howItComes(trx, shelf.today), early: true }, at);

  return {
    today: shelf.today,
    timeZone: shelf.timeZone,
    bags: here
      .sort((a, b) => b.roastedOn.localeCompare(a.roastedOn) || a.name.localeCompare(b.name, "en"))
      .flatMap((b) => {
        const is = at.bags.get(b.id);
        if (!is || (b.state !== "open" && b.state !== "frozen")) return [];
        const page = pages.find((p) => p.id === b.coffeeId);
        const line = lines.find((l) => l.id === b.item);
        // The coffees of a set have no answer of their own.
        const isWhole = b.item === b.id;
        const said = opinions.filter((o) => o.product_id === b.coffeeId);
        const sale = menu.find((c) => c.id === b.coffeeId);
        const last = brews.find((x) =>
          b.item ? x.item === b.item && x.coffeeId === b.coffeeId : x.row === b.id,
        );
        return [
          {
            id: b.id,
            name: b.name,
            roaster: b.shop,
            look: lookOf(b.coffeeId),
            page:
              page && page.status === "published" && ["active", "paused"].includes(page.shop_status)
                ? { market: page.market, shop: page.shop, coffee: page.coffee }
                : null,
            coffee: sale ? shop.card(sale) : null,
            order: line ? { number: line.number, item: isWhole ? line.id : null } : null,
            last:
              line && isWhole
                ? {
                    variantId: line.variantId,
                    size: line.size,
                    grind: line.grind,
                    quantity: line.quantity,
                    get: line.get,
                    cents: line.cents,
                  }
                : null,
            grams: b.grams,
            state: b.state,
            roastedOn: b.roastedOn,
            daysOld: is.daysOld,
            best: is.best,
            cups: Math.round(is.cups),
            full: cupsIn(b.grams),
            runsOutOn: is.runsOutOn,
            again: isWhole ? (said[0]?.again ?? null) : b.again,
            note: said.find((s) => s.note)?.note ?? b.note,
            brew: last ? { method: last.method, verdict: last.verdict } : null,
            recipes: recipes
              .filter((r) => r.product_id === b.coffeeId)
              .map((r) => ({
                method: r.method,
                coffeeGrams: Number(r.coffee_g),
                waterGrams: r.water_g,
                waterCelsius: r.water_c === null ? null : Number(r.water_c),
                grind: r.grind,
                steps: [...stepsFrom(r.steps)],
              })),
          },
        ];
      }),
    /** Bags from somewhere else, also those that are over. */
    byHand: byHand.map((b) => ({
      id: b.id,
      name: b.name,
      roaster: b.shop,
      look: lookOf(b.coffeeId),
      again: b.again,
      note: b.note,
      since: b.since,
    })),
    tried: (tried.rows[0]?.n ?? 0) + new Set(byHand.map((b) => `${b.name}, ${b.shop}`)).size,
    usualBrew: brews[0]?.method ?? (await tasteAnswers(trx, userId)).brew,
    next: next && {
      bag: next.last.id,
      name: next.last.name,
      on: next.on,
      hurry: next.hurry,
      same: next.same,
      coffee: shop.card(next.next),
      timeZone: next.next.shop.timeZone,
      get: next.get,
      roast: next.roast && { on: next.roast.roastOn, orderBy: next.roast.orderBy.toISOString() },
      comesOn: next.comesOn,
      openUntil: next.get === "pickup" ? shop.openUntil(next.next) : null,
    },
  };
}
