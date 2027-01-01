import { addDays, localTime, type MenuCoffee, NotFound, type PlainDate, whatIsTold } from "@eightblocks/core";
import { sql } from "kysely";
import { type Scoped, withLook } from "../actor";
import { loadMenu, loadShops } from "../menu";
import { boxesThatStay } from "../open-matters";
import { asSystem } from "../roles";
import { nameAtShop, partsFrom } from "../stores/orders";
import { mustWorkAt } from "../stores/shops";
import { type At, firstNamesOf, NOBODY, type WorkPageDeps } from "./work-base";

/** One batch with everything that was made of it, and how it is stopped (Web 7.13, 14.4). */
export function batchPages(deps: WorkPageDeps) {
  const { database, clock } = deps;
  const read = <T>(at: At, work: (trx: Scoped, now: Date) => Promise<T>): Promise<T> =>
    withLook(database, at.who, async (trx) => {
      await mustWorkAt(trx, at.who, at.shopId);
      return work(trx, clock.now());
    });
  const zoneOf = async (trx: Scoped, now: Date, id: string) => {
    const shop = (await loadShops(trx, now, [id])).get(id);
    if (!shop) throw new NotFound("roastery");
    return shop;
  };
  return {
    /** Where the bags of one roast are. */
    batch: (at: At, wish: { readonly product: string | null; readonly roasted: PlainDate | null }) =>
      read(at, async (trx, now) => {
        const extra = await trx
          .selectFrom("roast_extra_line as x")
          .innerJoin("roast as r", "r.id", "x.roast_id")
          .select(["x.product_id", "x.place", "x.grams", "r.roast_on", "r.roasted_at"])
          .where("r.roastery_id", "=", at.shopId)
          .execute();
        return asSystem(trx, async () => {
          const shop = await zoneOf(trx, now, at.shopId);
          const today = localTime(now, shop.timeZone).day;
          const from = addDays(today, -35);
          const menu = await loadMenu(trx, now, { roasteryIds: [at.shopId], everything: true });
          const lines = await trx
            .selectFrom("order_item as i")
            .innerJoin("orders as o", "o.id", "i.order_id")
            .innerJoin("product_variant as v", "v.id", "i.product_variant_id")
            .select([
              "v.product_id",
              "i.made_of",
              "i.roasted_on",
              "i.quantity",
              "i.unit_price_cents",
              "o.id",
              "o.user_id",
              "o.checkout_id",
            ])
            .where("o.roastery_id", "=", at.shopId)
            .where("o.is_test", "=", false)
            .where("o.status", "not in", ["draft", "cancelled", "refunded"])
            .where("i.roasted_on", ">=", from)
            .where("i.quantity", ">", 0)
            .execute();
          // Whoever has a coffee in a set has it too.
          const sold = lines.flatMap((l) => {
            const parts = partsFrom(l.made_of);
            return parts.length === 0 ? [l] : parts.map((p) => ({ ...l, product_id: p.productId }));
          });
          // A set is no roast: its bags stand under each coffee in it.
          const coffeesOf = (product: string): readonly string[] => {
            const parts = menu.find((c) => c.id === product)?.parts ?? [];
            return parts.length > 0 ? parts.map((p) => p.coffeeId) : [product];
          };
          const key = (product: string, day: string) => `${product} ${day}`;
          const found = new Map<string, { product: string; roastedOn: PlainDate; bags: number }>();
          const add = (product: string, day: PlainDate, bags: number) => {
            const k = key(product, day);
            const before = found.get(k);
            found.set(k, { product, roastedOn: day, bags: (before?.bags ?? 0) + bags });
          };
          for (const s of sold) if (s.roasted_on) add(s.product_id, s.roasted_on, s.quantity);
          const wholesale = await trx
            .selectFrom("wholesale_order as o")
            .innerJoin("wholesale_order_line as l", "l.order_id", "o.id")
            .innerJoin("company as c", "c.id", "o.company_id")
            .leftJoin("roast as r", "r.id", "o.roast_id")
            .select([
              "c.name as company",
              "l.product_id",
              "l.bags",
              "l.grams",
              "l.price_cents",
              "l.stop_id",
              "o.status",
            ])
            // The day on the bags. It can be another one than the day that was planned.
            .select(sql<PlainDate | null>`coalesce(l.roasted_on, o.roast_on)`.as("day"))
            .where("o.roastery_id", "=", at.shopId)
            .where("o.status", "in", ["placed", "out"])
            .where(sql<boolean>`coalesce(l.roasted_on, o.roast_on) >= ${from}`)
            .where((e) =>
              e.or([
                e("o.status", "=", "out"),
                e("r.roasted_at", "is not", null),
                e("l.roasted_on", "is not", null),
              ]),
            )
            .orderBy("c.name")
            .execute();
          for (const l of wholesale) if (l.product_id && l.day) add(l.product_id, l.day, l.bags);
          // Bags for their website or a market count, too, when nobody bought that coffee here.
          for (const x of extra)
            if (x.roasted_at && x.grams > 0 && x.roast_on >= from) add(x.product_id, x.roast_on, 0);
          for (const c of menu) {
            for (const s of c.sizes)
              if (s.shelf) for (const id of coffeesOf(c.id)) add(id, s.shelf.roastedOn, s.shelf.bags);
          }
          const name = (id: string) => menu.find((c: MenuCoffee) => c.id === id)?.name ?? "";
          const roasts = [...found.values()]
            .filter((r) => name(r.product) !== "")
            .sort((a, b) =>
              a.roastedOn === b.roastedOn
                ? name(a.product).localeCompare(name(b.product))
                : a.roastedOn < b.roastedOn
                  ? 1
                  : -1,
            );
          const pick =
            roasts.find(
              (r) =>
                (wish.product === null || r.product === wish.product) &&
                (wish.roasted === null || r.roastedOn === wish.roasted),
            ) ?? null;
          const mine = pick
            ? sold.filter((s) => s.product_id === pick.product && s.roasted_on === pick.roastedOn)
            : [];
          const business = wholesale.filter(
            (l) => l.product_id === pick?.product && l.day === pick?.roastedOn,
          );
          const theirs = (place: string) =>
            extra
              .filter(
                (x) => x.product_id === pick?.product && x.roast_on === pick?.roastedOn && x.place === place,
              )
              .reduce((n, x) => n + x.grams, 0);
          return {
            roasts: roasts.map((r) => ({ ...r, coffee: name(r.product) })),
            chosen: pick && {
              product: pick.product,
              coffee: name(pick.product),
              roastedOn: pick.roastedOn,
              shelf: menu
                .filter((c) => coffeesOf(c.id).includes(pick.product))
                .flatMap((c) => c.sizes)
                .filter((s) => s.shelf?.roastedOn === pick.roastedOn)
                .reduce((n, s) => n + (s.shelf?.bags ?? 0), 0),
              bags: mine.reduce((n, s) => n + s.quantity, 0),
              people: new Set(mine.map((s) => s.user_id ?? s.checkout_id)).size,
              paid: mine.reduce((n, s) => n + s.unit_price_cents * s.quantity, 0),
              website: theirs("website"),
              wholesale: theirs("wholesale") + business.reduce((n, l) => n + l.bags * l.grams, 0),
              /** They hear it from us, too. */
              businesses: [...new Set(business.map((l) => l.company))],
              /** Those who have it already. What is still here for the others stays here, and was never on an invoice. */
              cafesHave: [...new Set(business.filter((l) => l.status === "out").map((l) => l.company))],
              cafesCents: business
                .filter((l) => l.status === "out" && l.stop_id === null)
                .reduce((n, l) => n + l.bags * l.price_cents, 0),
              counter: theirs("shelf"),
            },
          };
        });
      }),

    stop: (at: At, id: string) =>
      read(at, async (trx, now) => {
        const steps = await trx
          .selectFrom("batch_stop_step")
          .select(["step", "note", "done_by", "done_at"])
          .where("batch_stop_id", "=", id)
          .execute();
        return asSystem(trx, async () => {
          const s = await trx
            .selectFrom("batch_stop as s")
            .innerJoin("product as p", "p.id", "s.product_id")
            .selectAll("s")
            .select("p.name")
            .where("s.id", "=", id)
            .where("s.roastery_id", "=", at.shopId)
            .executeTakeFirst();
          if (!s) throw new NotFound("stop");
          const shop = await zoneOf(trx, now, at.shopId);
          const people = await trx
            .selectFrom("batch_stop_order")
            .select(["order_id", "read_at", "choice"])
            .where("batch_stop_id", "=", id)
            .execute();
          const refunded = await trx
            .selectFrom("refund")
            .select((e) => e.fn.coalesce(e.fn.sum<number>("amount_cents"), e.lit(0)).as("n"))
            .where("order_id", "in", people.length > 0 ? people.map((p) => p.order_id) : [NOBODY])
            .where("created_at", ">=", s.stopped_at)
            .where("reason", "=", "batch_stopped")
            .executeTakeFirst();
          const reports = await trx
            .selectFrom("problem_report")
            .select((e) => e.fn.countAll<number>().as("n"))
            .where("product_id", "=", s.product_id)
            .where("roasted_on", "=", s.roasted_on)
            .where("created_at", "<", s.stopped_at)
            .executeTakeFirstOrThrow();
          const names = await firstNamesOf(
            trx,
            steps.map((x) => x.done_by),
          );
          const stay = await boxesThatStay(trx, at.shopId);
          const boxes = await trx
            .selectFrom("orders")
            .select(["id", "number", "pickup_name", "name_for_counter", "hides_name", "ship_to"])
            .where("id", "in", people.length > 0 ? people.map((p) => p.order_id) : [NOBODY])
            .where("id", "in", stay.size > 0 ? [...stay.keys()] : [NOBODY])
            .orderBy("number")
            .execute();
          const cafes = await trx
            .selectFrom("wholesale_order_line as l")
            .innerJoin("wholesale_order as o", "o.id", "l.order_id")
            .innerJoin("company as c", "c.id", "o.company_id")
            .select(["o.number", "c.name as company", "c.phone"])
            .where("o.roastery_id", "=", at.shopId)
            .where("o.status", "=", "out")
            .where("l.product_id", "=", s.product_id)
            .where(sql<boolean>`coalesce(l.roasted_on, o.roast_on) = ${s.roasted_on}`)
            .orderBy("c.name")
            .orderBy("o.number")
            .execute();
          return {
            id: s.id,
            kind: s.kind,
            coffee: s.name,
            roastedOn: s.roasted_on,
            ...whatIsTold({ message: s.message, toldAt: s.told_at }),
            stoppedAt: s.stopped_at,
            stoppedBy: s.stopped_by,
            toldAt: s.told_at,
            chooseBy: s.choose_by,
            reopenedAt: s.reopened_at,
            timeZone: shop.timeZone,
            people: people.length,
            read: people.filter((p) => p.read_at !== null).length,
            newBags: people.filter((p) => p.choice === "new_bag").length,
            refunds: people.filter((p) => p.choice === "refund").length,
            undecided: people.filter((p) => p.choice === null).length,
            boxes: boxes.flatMap((o) => {
              const why = stay.get(o.id);
              return why ? [{ number: o.number, name: nameAtShop(o), why }] : [];
            }),
            cafes,
            refunded: Number(refunded?.n ?? 0),
            reportsBefore: Number(reports.n),
            steps: (["shelf", "cafes", "own_website", "counter_sign", "written_down"] as const).map(
              (step) => {
                const done = steps.find((x) => x.step === step);
                return {
                  step,
                  done: done !== undefined,
                  by: done ? (names.get(done.done_by) ?? null) : null,
                  at: done?.done_at ?? null,
                  note: done?.note ?? null,
                };
              },
            ),
          };
        });
      }),
  };
}
