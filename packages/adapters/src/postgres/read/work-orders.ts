import { addDays, bestDays, dayOfBag, findByName, localTime, type OrderStatus } from "@eightblocks/core";
import { sql } from "kysely";
import { loadMenu } from "../menu";
import { asSystem } from "../roles";
import { loadOrders, STATUS_SINCE } from "../stores/orders";
import type { At, LineOnPage, WorkBase } from "./work-base";

// The orders of a shop: the list, by a code, and the cards of gifts.

const OPEN: readonly OrderStatus[] = ["placed", "scheduled", "roasted", "ready"];
const PAGE = 20;
/** So far back somebody is found by the sound of a name. */
const HEARD_DAYS = 60;
/** A code of an order that is over is known for so long. */
const CODE_DAYS = 30;

export function orderPages(base: WorkBase) {
  const { read, shopOf, lines, businessBags } = base;
  return {
    /** The cards for the boxes of gifts. Not of one that waits for an address: somebody may still say no. */
    giftCards: (at: At, number: string | null) =>
      read(at, async (trx, now) => {
        const shop = await asSystem(trx, () => shopOf(trx, now, at.shopId));
        let query = trx
          .selectFrom("orders as o")
          .select("o.id")
          .where("o.roastery_id", "=", at.shopId)
          .where("o.is_gift", "=", true)
          .where("o.waits_for_address", "=", false);
        query = number
          ? query.where("o.number", "=", number).where("o.status", "!=", "draft")
          : query.where("o.status", "in", ["placed", "scheduled", "roasted"]);
        const orders = await loadOrders(
          trx,
          now,
          (await query.orderBy("o.roast_date").orderBy("o.placed_at").execute()).map((r) => r.id),
        );
        const menu = await asSystem(trx, () =>
          loadMenu(trx, now, {
            productIds: [...new Set(orders.flatMap((o) => o.items.map((i) => i.productId)))],
            everything: true,
          }),
        );
        return {
          shop,
          today: localTime(now, shop.timeZone).day,
          cards: orders.flatMap((order) => {
            const [item] = order.items;
            if (!order.gift || !item) return [];
            const day = dayOfBag(item, order);
            const coffee = menu.find((c) => c.id === item.productId);
            return [
              {
                order,
                gift: order.gift,
                item,
                roastedOn: day,
                best: coffee && day ? bestDays(coffee, day) : null,
              },
            ];
          }),
        };
      }),

    orders: (
      at: At,
      o: {
        readonly show: "open" | "today" | "next" | "to_roast" | "waiting" | "to_ship" | "done";
        readonly q: string | null;
        readonly before: string | null;
      },
    ) =>
      read(at, async (trx, now) => {
        const shop = await asSystem(trx, () => shopOf(trx, now, at.shopId));
        const today = localTime(now, shop.timeZone).day;
        const open = await trx
          .selectFrom("orders")
          .select(["id", "number", "status", "fulfillment", "roast_date", "waits_for_address"])
          .where("roastery_id", "=", at.shopId)
          .where("status", "in", [...OPEN])
          .orderBy("roast_date")
          .orderBy("placed_at")
          .execute();
        const next = open.map((x) => x.roast_date).find((d) => d !== null && d > today) ?? null;
        // A gift without an address may move to another roast.
        const waitsForRoast = (x: (typeof open)[number]) =>
          ["placed", "scheduled"].includes(x.status) && !x.waits_for_address;
        const kinds = {
          open,
          today: open.filter((x) => waitsForRoast(x) && x.roast_date === today),
          next: open.filter((x) => waitsForRoast(x) && next !== null && x.roast_date === next),
          to_roast: open.filter((x) => ["placed", "scheduled"].includes(x.status) && x.roast_date !== null),
          waiting: open.filter((x) => x.fulfillment === "pickup" && x.status === "ready"),
          to_ship: open.filter(
            (x) =>
              x.fulfillment === "shipping" &&
              (x.status === "roasted" || (waitsForRoast(x) && x.roast_date === null)),
          ),
        };
        const { to_roast: _, ...counted } = kinds;
        const counts = Object.fromEntries(Object.entries(counted).map(([k, v]) => [k, v.length])) as Record<
          keyof typeof counted,
          number
        >;

        /** What is over, the last one first: somebody can have ordered it weeks ago and picked it up a minute ago. */
        const over = () =>
          asSystem(trx, () =>
            trx
              .selectFrom(
                trx
                  .selectFrom("orders")
                  .select(["id", "number", "status", "placed_at", "created_at"])
                  .where("roastery_id", "=", at.shopId)
                  .where("status", "in", ["shipped", "fulfilled", "expired", "cancelled", "refunded"])
                  .orderBy("placed_at", "desc")
                  .limit(500)
                  .as("o"),
              )
              .select(["o.id", "o.number"])
              .orderBy(STATUS_SINCE, "desc")
              .orderBy("o.number", "desc")
              .execute(),
          );
        /** By a name or a number. */
        const like = async (q: string) => {
          const words = `%${q.replace(/[%_\\]/g, "\\$&")}%`;
          // A gift that waits for an address stands on the lists with the name of whoever gets it.
          const forThem = await asSystem(trx, () =>
            trx
              .selectFrom("gift as g")
              .innerJoin("orders as x", "x.id", "g.order_id")
              .select("x.id")
              .where("x.roastery_id", "=", at.shopId)
              .where("x.waits_for_address", "=", true)
              .where("g.to_name", "ilike", words)
              .execute(),
          );
          const spelled = await trx
            .selectFrom("orders")
            .select(["id", "number"])
            .where("roastery_id", "=", at.shopId)
            .where("status", "!=", "draft")
            .where((e) =>
              e.or([
                e("number", "ilike", words),
                e("pickup_name", "ilike", words),
                e("name_for_counter", "ilike", words),
                e(sql<string>`ship_to ->> 'recipient'`, "ilike", words),
                ...(forThem.length > 0
                  ? [
                      e(
                        "id",
                        "in",
                        forThem.map((g) => g.id),
                      ),
                    ]
                  : []),
              ]),
            )
            .orderBy("placed_at", "desc")
            .orderBy("number", "desc")
            .limit(500)
            .execute();
          // As it is heard: Sean finds Shaun, and Bob finds Robert. What waits comes first, then the newest.
          const heard = /\d/.test(q)
            ? []
            : findByName(
                q,
                await trx
                  .selectFrom("orders")
                  .select(["id", "number"])
                  .select(
                    sql<string>`coalesce(name_for_counter, pickup_name, ship_to ->> 'recipient', '')`.as(
                      "name",
                    ),
                  )
                  .where("roastery_id", "=", at.shopId)
                  .where("status", "!=", "draft")
                  .where((e) =>
                    e.or([
                      e("status", "in", [...OPEN]),
                      e("placed_at", ">", new Date(now.getTime() - HEARD_DAYS * 86_400_000)),
                    ]),
                  )
                  .orderBy(sql`status = any(${sql.val([...OPEN])}::text[])`, "desc")
                  .orderBy("placed_at", "desc")
                  .limit(5_000)
                  .execute(),
                (x) => x.name,
              );
          return [...new Map([...heard, ...spelled].map((x) => [x.id, x])).values()];
        };
        const rows = o.q ? await like(o.q) : o.show === "done" ? await over() : kinds[o.show];
        const start = o.before ? rows.findIndex((r) => r.number === o.before) + 1 : 0;
        const ids = rows.slice(start, start + PAGE).map((r) => r.id);
        const more = rows.length > start + PAGE;
        const found = await lines(trx, now, ids);
        // A café asks for its bags by its own name.
        const cafes =
          o.q && !o.before
            ? findByName(
                o.q,
                await asSystem(trx, () => businessBags(trx, at.shopId, { leavesBy: addDays(today, 30) })),
                (b) => b.company,
              )
            : [];
        return {
          counts,
          today,
          lines: found,
          cafes,
          next: more ? (found.at(-1)?.order.number ?? null) : null,
        };
      }),

    /** Four numbers that somebody typed, or the picture on a phone. What waits comes first. */
    codeFound: (at: At, o: { readonly code: string; readonly number: string | null }) =>
      read(at, (trx, now) =>
        asSystem(trx, async () => {
          const rows = await trx
            .selectFrom("orders")
            .select(["id", "status"])
            .where("pickup_code", "=", o.code.trim().toUpperCase())
            .where("status", "!=", "draft")
            // The picture names the order, also one of another shop. Four numbers alone mean this shop. A new bag has the code of the first one,
            // and whoever comes for it may still show the picture of that one.
            .where((e) =>
              o.number
                ? e.or([
                    e("number", "=", o.number.toUpperCase()),
                    e(
                      "replaces_order_id",
                      "in",
                      e
                        .selectFrom("orders as first")
                        .select("first.id")
                        .where("first.number", "=", o.number.toUpperCase()),
                    ),
                  ])
                : e.and([
                    e("roastery_id", "=", at.shopId),
                    e.or([
                      e("status", "in", [...OPEN, "expired"]),
                      e("placed_at", ">", new Date(now.getTime() - CODE_DAYS * 86_400_000)),
                    ]),
                  ]),
            )
            .orderBy("placed_at", "desc")
            .limit(10)
            .execute();
          const found = await lines(
            trx,
            now,
            rows.map((x) => x.id),
          );
          const isOver = (l: LineOnPage) => ["fulfilled", "cancelled", "refunded"].includes(l.order.status);
          return found.sort((a, b) => Number(isOver(a)) - Number(isOver(b)));
        }),
      ),
  };
}
