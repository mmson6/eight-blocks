import {
  type Address,
  awaitedOn,
  ChangedMeanwhile,
  canReadAtCounter,
  cents,
  isMissing,
  localTime,
  NotFound,
  type OrderItem,
  type OrderRecord,
  type OrderStatus,
  type Orders,
  type PlainDate,
  type PromisedRules,
  priceDifference,
  withPromised,
} from "@eightblocks/core";
import { sql } from "kysely";
import type { Scoped } from "../actor";
import { loadShops } from "../menu";
import { SOMETHING_IS_OPEN } from "../open-matters";
import { asSystem } from "../roles";
import { bookStore } from "./books";
import { giftFrom } from "./gifts";
import { tellLockScreens, theseOrders, wakeWidgets } from "./lock-screens";
import { stopStore } from "./problems";

const CHECK_VIOLATION = "23514";

/** `[{product_id, name, grams}]`: the coffees of a set, as it was when it was sold. */
export const partsFrom = (json: unknown): OrderItem["madeOf"] =>
  Array.isArray(json)
    ? (json as { product_id: string; name: string; grams: number }[]).map((p) => ({
        productId: p.product_id,
        name: p.name,
        grams: p.grams,
      }))
    : [];

/** What the counter reads: their name in letters that it can call out, or the number in place of an insult (roasters 3.6). */
export const counterNameOf = (o: {
  readonly number: string;
  readonly pickup_name: string | null;
  readonly name_for_counter: string | null;
  readonly hides_name: boolean;
}): string => (o.hides_name ? o.number : (o.name_for_counter ?? o.pickup_name ?? o.number));
/** The same in the database, for a list in the order of the shelf. */
export const COUNTER_NAME = sql<string>`case when o.hides_name then o.number else coalesce(o.name_for_counter, o.pickup_name, o.number) end`;
/** How the lists of a shop call somebody whose coffee may have gone in a box. */
export const nameAtShop = (o: Parameters<typeof counterNameOf>[0] & { readonly ship_to: unknown }): string =>
  o.pickup_name === null
    ? ((o.ship_to as { recipient?: string } | null)?.recipient ?? o.number)
    : counterNameOf(o);

/** The person decides which orders they may see. What stands in them is then read by our own code. */
export async function loadOrders(trx: Scoped, now: Date, ids: readonly string[]): Promise<OrderRecord[]> {
  if (ids.length === 0) return [];
  return asSystem(trx, async () => {
    const rows = await trx
      .selectFrom("orders as o")
      .innerJoin("checkout as c", "c.id", "o.checkout_id")
      .leftJoin("auth_user as u", "u.id", "c.user_id")
      .leftJoin("roast as r", "r.id", "o.roast_id")
      .leftJoin("order_transfer as t", "t.order_id", "o.id")
      .selectAll("o")
      .select([
        "c.guest_email",
        "u.email as user_email",
        "r.pickup_from",
        "r.boxes_leave_at",
        "t.released_at",
        "t.card_fee_cents",
      ])
      .select(
        sql<Date>`coalesce(
          (select max(e.occurred_at) from order_event e where e.order_id = o.id and e.kind = any (
            case o.status
              when 'placed' then array['placed', 'moved', 'counter']
              when 'scheduled' then array['scheduled', 'undone']
              when 'roasted' then array['roasted', 'returned']
              when 'ready' then array['ready', 'undone']
              when 'shipped' then array['shipped', 'reshipped']
              when 'fulfilled' then array['handed_over', 'got_it', 'delivered', 'batch_choice']
              when 'expired' then array['expired']
              when 'cancelled' then array['cancelled']
              when 'refunded' then array['refunded']
              else array['placed'] end)),
          o.placed_at, o.created_at)`.as("status_since"),
      )
      .select(
        sql<boolean>`coalesce((select s.status = 'returned' and s.settled_at is null from shipment s where s.order_id = o.id
                               order by s.created_at desc limit 1), false)`.as("came_back"),
      )
      .select(
        sql<boolean>`o.status = 'fulfilled' and coalesce((select e.kind = 'got_it' from order_event e
          where e.order_id = o.id and e.kind in ('handed_over', 'got_it') order by e.occurred_at desc, e.id desc limit 1), false)`.as(
          "said_so",
        ),
      )
      .where("o.id", "in", [...ids])
      .orderBy("o.number")
      .execute();
    const items = await trx
      .selectFrom("order_item as i")
      .innerJoin("product_variant as v", "v.id", "i.product_variant_id")
      .leftJoin("roast as r", "r.id", "i.roast_id")
      .selectAll("i")
      .select((e) => [
        "v.product_id",
        "r.roast_on",
        "r.ask_again_at",
        e
          .selectFrom("order_item as n")
          .select((x) => x.fn.coalesce(x.fn.sum<number>("n.quantity"), x.lit(0)).as("bags"))
          .whereRef("n.instead_of_id", "=", "i.id")
          .as("replaced"),
      ])
      .where("i.order_id", "in", [...ids])
      .orderBy("i.name_snapshot")
      .execute();
    const shops = await loadShops(trx, now, [...new Set(rows.map((r) => r.roastery_id))]);
    // A new bag is for the same person as the one that went wrong.
    const presents = rows.filter((o) => o.is_gift).map((o) => o.replaces_order_id ?? o.id);
    const gifts =
      presents.length === 0
        ? []
        : await trx.selectFrom("gift").selectAll().where("order_id", "in", presents).execute();
    return rows.map((o): OrderRecord => {
      const gift = gifts.find((g) => g.order_id === (o.replaces_order_id ?? o.id));
      const shop = shops.get(o.roastery_id);
      if (!shop) throw new NotFound("roastery");
      const fee = o.fee_snapshot as { cardFeeCents?: number } | null;
      const mine = items.filter((i) => i.order_id === o.id);
      const everyLine = mine.map(
        (i): OrderItem => ({
          id: i.id,
          variantId: i.product_variant_id,
          productId: i.product_id,
          name: i.name_snapshot,
          size: i.size_snapshot,
          grams: i.grams ?? 0,
          grind: i.grind,
          quantity: i.quantity,
          replaced: Number(i.replaced),
          moneyBack: i.money_back_bags,
          price: cents(i.unit_price_cents),
          roastId: i.roast_id,
          roastOn: i.roast_on,
          roastedOn: i.roasted_on,
          saidRoastedAt: i.said_roasted_at,
          madeOf: partsFrom(i.made_of),
        }),
      );
      const lines = everyLine.filter((i) => i.quantity > 0);
      const askedOn = awaitedOn({ roastOn: o.roast_date, items: lines });
      return {
        id: o.id,
        number: o.number,
        checkoutId: o.checkout_id,
        shop: withPromised(shop, o.city_rules as Partial<PromisedRules> | null),
        person: { userId: o.user_id, email: o.guest_email ?? o.user_email },
        status: o.status,
        statusSince: o.status_since,
        fulfillment: o.fulfillment,
        changeUntil: o.change_until,
        cameBack: o.came_back,
        saidSo: o.said_so,
        // Without a new bag they have tasted it, and the shop had forgotten to press "Hand over".
        neverLeft: o.status === "fulfilled" && o.fulfilled_at === null && lines.some((i) => i.replaced > 0),
        isNewBag: o.replaces_order_id !== null,
        pickupName: o.pickup_name,
        counterName: counterNameOf(o),
        shipTo: o.ship_to as unknown as Address | null,
        roastId: o.roast_id,
        roastOn: o.roast_date,
        pickupFrom: o.ready_by ?? o.pickup_from,
        newTime: o.ready_by !== null,
        boxesLeaveAt: o.boxes_leave_at,
        askAgainAt: mine.find((i) => i.roast_on === askedOn)?.ask_again_at ?? null,
        leavesOn: o.leaves_on,
        holdUntil: o.hold_until,
        arrives: o.arrives_from && o.arrives_until ? { from: o.arrives_from, until: o.arrives_until } : null,
        coffee: cents(o.subtotal_cents),
        readyAt: o.ready_at,
        ours: cents(o.discount_cents + o.points_cents),
        shipping: cents(o.shipping_cents),
        tax: cents(o.tax_cents),
        total: cents(o.total_cents),
        commission: cents(o.fee_cents),
        cardFee: cents(o.card_fee_cents ?? fee?.cardFeeCents ?? 0),
        taxFiledBy: o.tax_filed_by,
        points: { used: o.points_used, cents: cents(o.points_cents), brings: o.points_earned },
        acquisition: o.acquisition,
        orderSeq: o.order_seq,
        isTest: o.is_test,
        isSample: o.is_sample,
        placedAt: o.placed_at,
        releasedAt: o.released_at,
        newBag:
          o.replaces_order_id && o.new_bag_on
            ? { forOrderId: o.replaces_order_id, on: o.new_bag_on, reportId: o.replaces_report_id }
            : null,
        labelOn: o.label_on,
        waitsForAddress: o.waits_for_address,
        isMissing: isMissing(lines),
        gift: gift ? giftFrom(gift) : null,
        items: lines,
        gone: everyLine.filter((i) => i.quantity === 0),
        without: mine
          .filter((i) => i.left_out_bags > 0)
          .map((i) => ({
            id: i.id,
            variantId: i.product_variant_id,
            name: i.name_snapshot,
            size: i.size_snapshot,
            grind: i.grind,
            bags: i.left_out_bags,
            price: cents(i.unit_price_cents),
          })),
      };
    });
  });
}

/** The lines of which a bag stands apart already, with a name on it. */
export async function setAsideOf(trx: Scoped, orderId: string): Promise<readonly string[]> {
  const rows = await trx
    .selectFrom("order_item as i")
    .select("i.id")
    .where("i.order_id", "=", orderId)
    .where((e) =>
      e.exists(e.selectFrom("packed_bag as b").select("b.bag").whereRef("b.order_item_id", "=", "i.id")),
    )
    .execute();
  return rows.map((r) => r.id);
}

export function orderStore(trx: Scoped, now: () => Date): Orders {
  const load = (ids: readonly string[]) => loadOrders(trx, now(), ids);
  return {
    async get(ref) {
      // As the person who asks: row-level security leaves out what is not theirs. Then the lock.
      let visible = trx.selectFrom("orders").select("id");
      visible = "id" in ref ? visible.where("id", "=", ref.id) : visible.where("number", "=", ref.number);
      const found = await visible.executeTakeFirst();
      if (!found) throw new NotFound("order");
      await asSystem(trx, () =>
        trx.selectFrom("orders").select("id").where("id", "=", found.id).forNoKeyUpdate().execute(),
      );
      const [order] = await load([found.id]);
      if (!order) throw new NotFound("order");
      return order;
    },

    async ofCheckout(checkoutId) {
      const rows = await trx
        .selectFrom("orders")
        .select("id")
        .where("checkout_id", "=", checkoutId)
        .execute();
      return load(rows.map((r) => r.id));
    },

    async ofRoast(roastId, statuses) {
      const rows = await trx
        .selectFrom("orders as o")
        .select("o.id")
        .where((e) =>
          e.or([
            e("o.roast_id", "=", roastId),
            e.exists(
              e
                .selectFrom("order_item as i")
                .select("i.id")
                .whereRef("i.order_id", "=", "o.id")
                .where("i.roast_id", "=", roastId),
            ),
          ]),
        )
        .where("o.status", "in", [...statuses])
        .orderBy("o.number")
        .execute();
      return load(rows.map((r) => r.id));
    },

    async step(order, { to, event, at, by, proof, note, change }) {
      await asSystem(trx, async () => {
        try {
          const result = await trx
            .updateTable("orders")
            .set({
              ...(to === order.status ? {} : { status: to }),
              ...(order.status === "draft" && to === "placed" ? { placed_at: at } : {}),
              ...(change?.roastId === undefined ? {} : { roast_id: change.roastId }),
              ...(change?.roastOn === undefined ? {} : { roast_date: change.roastOn }),
              ...(change?.changeUntil === undefined ? {} : { change_until: change.changeUntil }),
              ...(change?.readyAt === undefined ? {} : { ready_at: change.readyAt }),
              ...(change?.readyBy === undefined ? {} : { ready_by: change.readyBy }),
              ...(change?.holdUntil === undefined ? {} : { hold_until: change.holdUntil }),
              ...(change?.fulfilledAt === undefined ? {} : { fulfilled_at: change.fulfilledAt }),
              ...(change?.fulfillment === undefined ? {} : { fulfillment: change.fulfillment }),
              ...(change?.labelOn === undefined ? {} : { label_on: change.labelOn }),
              ...(change?.leavesOn === undefined ? {} : { leaves_on: change.leavesOn }),
              ...(change?.waitsForAddress === undefined ? {} : { waits_for_address: change.waitsForAddress }),
              // What the counter read in place of the old name goes with it.
              ...(change?.pickupName === undefined
                ? {}
                : {
                    pickup_name: change.pickupName,
                    hides_name: false,
                    name_for_counter:
                      change.pickupName === null || canReadAtCounter(change.pickupName)
                        ? null
                        : (q) =>
                            q
                              .selectFrom("customer_profile as c")
                              .select("c.name_for_counter")
                              .whereRef("c.user_id", "=", "orders.user_id"),
                  }),
              ...(change?.shipTo === undefined
                ? {}
                : { ship_to: change.shipTo === null ? null : JSON.stringify(change.shipTo) }),
              ...(change?.arrives === undefined
                ? {}
                : {
                    arrives_from: change.arrives?.from ?? null,
                    arrives_until: change.arrives?.until ?? null,
                  }),
              updated_at: at,
            })
            .where("id", "=", order.id)
            .where("status", "=", order.status)
            .executeTakeFirst();
          if (result.numUpdatedRows !== 1n) throw new ChangedMeanwhile(order.number);
        } catch (error) {
          // The second lock in the database said no (`order_step_is_possible`).
          if ((error as { code?: string }).code === CHECK_VIOLATION) {
            throw new ChangedMeanwhile(order.number, { cause: error });
          }
          throw error;
        }
        await writeEvent(trx, order.id, event, at, by, proof, note);
        await tellLockScreens(trx, theseOrders([order.id]), now());
        await wakeWidgets(trx, theseOrders([order.id]), now());
      });
    },

    note: (orderId, event, at, by, note) =>
      asSystem(trx, () => writeEvent(trx, orderId, event, at, by, undefined, note)),

    changeItem: (itemId, change) =>
      asSystem(trx, async () => {
        await trx
          .updateTable("order_item")
          .set({
            ...(change.grind === undefined ? {} : { grind: change.grind }),
            ...(change.roastId === undefined ? {} : { roast_id: change.roastId }),
            ...(change.roastedOn === undefined ? {} : { roasted_on: change.roastedOn }),
            ...(change.saidRoastedAt === undefined ? {} : { said_roasted_at: change.saidRoastedAt }),
            ...(change.variantId === undefined ? {} : { product_variant_id: change.variantId }),
            ...(change.name === undefined ? {} : { name_snapshot: change.name }),
            ...(change.size === undefined ? {} : { size_snapshot: change.size }),
            ...(change.grams === undefined ? {} : { grams: change.grams }),
            ...(change.price === undefined ? {} : { unit_price_cents: change.price }),
          })
          .where("id", "=", itemId)
          .execute();
      }),

    payDifference: (order, amount, at) =>
      asSystem(trx, async () => {
        await trx
          .updateTable("orders")
          .set((e) => ({
            subtotal_cents: e("subtotal_cents", "+", amount),
            discount_cents: e("discount_cents", "+", amount),
            updated_at: at,
          }))
          .where("id", "=", order.id)
          .execute();
        await trx
          .updateTable("order_transfer")
          .set((e) => ({ amount_cents: e("amount_cents", "+", amount) }))
          .where("order_id", "=", order.id)
          .execute();
        await bookStore(trx).write(priceDifference(amount), {
          roasteryId: order.shop.id,
          checkoutId: order.checkoutId,
          orderId: order.id,
          at,
        });
      }),

    codeIs: (orderId, typed) =>
      asSystem(trx, async () => {
        const o = await trx
          .selectFrom("orders")
          .select("pickup_code")
          .where("id", "=", orderId)
          .executeTakeFirst();
        return o?.pickup_code !== null && o?.pickup_code === typed.trim().toUpperCase();
      }),

    needsCode: (orderId) =>
      asSystem(trx, async () => {
        const o = await trx
          .selectFrom("orders as o")
          .innerJoin("roastery as r", "r.id", "o.roastery_id")
          .select("r.pickup_proof")
          .where("o.id", "=", orderId)
          .executeTakeFirst();
        return o?.pickup_proof === "code";
      }),

    waiting: (at) =>
      asSystem(trx, async () => {
        const rows = await trx
          .selectFrom("orders as o")
          .leftJoin("roast as r", "r.id", "o.roast_id")
          .select("o.id")
          .where((e) =>
            e.or([
              e("o.status", "in", ["placed", "scheduled", "roasted"]),
              e.and([e("o.status", "=", "ready"), e("o.fulfillment", "=", "shipping")]),
            ]),
          )
          .where("o.is_test", "=", false)
          .where((e) =>
            e.or([
              // From the evening of its roast day on, or a bag from the shelf that nobody has set aside.
              e("r.roast_on", "<=", localTime(at, "UTC").day),
              // "One trip": the first of two roasts is over, and nobody has confirmed it.
              e.exists(
                e
                  .selectFrom("order_item as i")
                  .innerJoin("roast as x", "x.id", "i.roast_id")
                  .select("i.id")
                  .whereRef("i.order_id", "=", "o.id")
                  .where("i.roasted_on", "is", null)
                  .where("x.roast_on", "<=", localTime(at, "UTC").day),
              ),
              e.and([e("o.roast_id", "is", null), e("o.placed_at", "<", new Date(at.getTime() - 3_600_000))]),
            ]),
          )
          .orderBy("o.number")
          .execute();
        return rows.map((r) => r.id);
      }),

    heldUntilBefore: (at) =>
      asSystem(trx, async () => {
        const rows = await trx
          .selectFrom("orders")
          .select("id")
          .where("status", "=", "ready")
          .where("hold_until", "<=", localTime(at, "UTC").day)
          .execute();
        return rows.map((r) => r.id);
      }),

    lastWord: (orderId) =>
      asSystem(trx, async () => {
        const { rows } = await sql<{ is_open: boolean; at: Date | null }>`
          select ${SOMETHING_IS_OPEN} as is_open, greatest(
            (select max(c.chosen_at) from order_choice c where c.order_id = o.id),
            (select max(p.decided_at) from problem_report p where p.order_id = o.id),
            (select max(q.answered_at) from shop_question q join problem_report p on p.id = q.problem_report_id
             where p.order_id = o.id),
            (select max(greatest(b.chosen_at, s.reopened_at)) from batch_stop_order b
             join batch_stop s on s.id = b.batch_stop_id where b.order_id = o.id)) as at
          from orders o where o.id = ${orderId}`.execute(trx);
        return rows[0]?.is_open ? "open" : (rows[0]?.at ?? null);
      }),

    onTheShelf: () =>
      asSystem(trx, async () => {
        const rows = await trx
          .selectFrom("orders as o")
          .innerJoin("roastery as r", "r.id", "o.roastery_id")
          .select(["o.id", "o.roastery_id", "o.ready_at", "o.hold_until", "r.timezone"])
          .where("o.status", "=", "ready")
          .where("o.is_test", "=", false)
          .where(sql<boolean>`not ${SOMETHING_IS_OPEN}`)
          .execute();
        return rows.flatMap((r) =>
          r.ready_at && r.hold_until
            ? [
                {
                  id: r.id,
                  shopId: r.roastery_id,
                  readyOn: localTime(r.ready_at, r.timezone).day,
                  holdUntil: r.hold_until,
                  timeZone: r.timezone,
                },
              ]
            : [],
        );
      }),

    tasteAnswer: (o) =>
      asSystem(trx, async () => {
        const said = { again: o.again, because: o.because };
        const { userId } = o.order.person;
        await trx
          .insertInto("taste_answer")
          .values({
            order_item_id: o.item.id,
            roastery_id: o.order.shop.id,
            product_id: o.item.productId,
            user_id: userId,
            ...said,
            note: o.note || null,
            answered_at: o.at,
          })
          .onConflict((c) =>
            c.column("order_item_id").doUpdateSet({
              ...said,
              ...(o.note === null ? {} : { note: o.note || null }),
              answered_at: o.at,
            }),
          )
          .execute();
        if (!userId) return;
        // What they had written on the shelf before they said what they think (App 6.3).
        if (o.note !== null)
          await trx
            .updateTable("shelf_bag")
            .set({ note: null })
            .where("user_id", "=", userId)
            .where("product_id", "=", o.item.productId)
            .execute();
        // One person, one opinion: what they said about earlier bags of this coffee follows.
        await trx
          .updateTable("taste_answer")
          .set({ ...said, ...(o.note === null ? {} : { note: null }) })
          .where("user_id", "=", userId)
          .where("product_id", "=", o.item.productId)
          .where("order_item_id", "!=", o.item.id)
          .execute();
      }),

    numbersIn: (checkoutId) =>
      asSystem(trx, async () => {
        const rows = await trx
          .selectFrom("orders")
          .select("number")
          .where("checkout_id", "=", checkoutId)
          .where("status", "!=", "draft")
          .orderBy("number")
          .execute();
        return rows.map((r) => r.number);
      }),

    addNewBag: (bag) =>
      asSystem(trx, async () => {
        const { like, for: paid } = bag;
        const { rows } = await sql<{ id: string }>`
          insert into orders (checkout_id, roastery_id, user_id, number, part, status, placed_at, fulfillment,
                              pickup_code, pickup_name, ship_to, shipping_address_hash, roast_id, roast_date,
                              change_until, arrives_from, arrives_until, leaves_on, subtotal_cents, total_cents, acquisition,
                              order_seq, fee_bps, fee_cents, fee_snapshot, tax_filed_by, city_rules, replaces_order_id,
                              replaces_report_id, replaces_stop_id, new_bag_on, is_gift, created_at, updated_at)
          select o.checkout_id, o.roastery_id, o.user_id, ${bag.number},
                 (select max(x.part) + 1 from orders x where x.checkout_id = o.checkout_id
                    and x.roastery_id = o.roastery_id),
                 'placed', ${bag.at}, ${like.fulfillment}, o.pickup_code, ${like.pickupName},
                 ${like.shipTo ? JSON.stringify(like.shipTo) : null}::jsonb, o.shipping_address_hash,
                 ${bag.roast.id}, ${bag.roast.roastOn}, ${bag.roast.orderBy}, ${bag.arrives?.from ?? null},
                 ${bag.arrives?.until ?? null}, ${bag.leavesOn}, 0, 0, o.acquisition, o.order_seq, 0, 0, '{}'::jsonb, o.tax_filed_by, o.city_rules,
                 o.id, ${"reportId" in bag.because ? bag.because.reportId : null},
                 ${"stopId" in bag.because ? bag.because.stopId : null}, ${bag.on}, o.is_gift, ${bag.at}, ${bag.at}
          from orders o where o.id = ${paid.id}
          returning id`.execute(trx);
        const id = rows[0]?.id;
        if (!id) throw new NotFound("order");
        await trx
          .insertInto("order_item")
          .values(
            bag.items.map(({ item, bags, roastId }) => ({
              order_id: id,
              product_variant_id: item.variantId,
              name_snapshot: item.name,
              size_snapshot: item.size,
              grams: item.grams || null,
              grind: item.grind,
              quantity: bags,
              unit_price_cents: item.price,
              roast_id: roastId,
              instead_of_id: item.id,
            })),
          )
          .execute();
        await trx
          .insertInto("order_transfer")
          .values({
            order_id: id,
            roastery_id: like.shop.id,
            amount_cents: bag.shopGets,
            card_fee_cents: 0,
            created_at: bag.at,
          })
          .execute();
        await writeEvent(trx, id, "placed", bag.at, { kind: "system" }, undefined, "new_bag");
        return { id };
      }),

    takeBackOwed: (orderId, share) =>
      asSystem(trx, async () => {
        const t = await trx
          .selectFrom("order_transfer")
          .select("amount_cents")
          .where("order_id", "=", orderId)
          .where("released_at", "is", null)
          .forNoKeyUpdate()
          .executeTakeFirst();
        if (!t) return cents(0);
        const isAll = !share || share.part >= share.of;
        const back = isAll ? t.amount_cents : Math.round((t.amount_cents * share.part) / share.of);
        await trx
          .updateTable("order_transfer")
          .set({ amount_cents: t.amount_cents - back })
          .where("order_id", "=", orderId)
          .execute();
        return cents(back);
      }),

    leaveOut: (orderId, some, o) =>
      asSystem(trx, async () => {
        for (const { item, bags } of some)
          await sql`update order_item set
                      left_out_bags = left_out_bags + least(quantity, ${bags}::int),
                      quantity = quantity - least(quantity, ${bags}::int),
                      money_back_bags = case when ${o?.werePaidBack ?? false} then greatest(money_back_bags - ${bags}::int, 0)
                                        else least(money_back_bags, quantity - least(quantity, ${bags}::int)) end,
                      roast_id = case when quantity <= ${bags}::int then null else roast_id end
                    where id = ${item.id}`.execute(trx);
        await tellLockScreens(trx, theseOrders([orderId]), now());
        await wakeWidgets(trx, theseOrders([orderId]), now());
      }),
    settledWithMoney: (some) =>
      asSystem(trx, async () => {
        for (const { item, bags } of some)
          await sql`update order_item set money_back_bags = least(quantity, money_back_bags + ${bags}::int)
                    where id = ${item.id}`.execute(trx);
      }),

    offShelf: (orderId, by, at) =>
      asSystem(trx, async () => {
        const done = await trx
          .updateTable("orders")
          .set({ off_shelf_at: at, off_shelf_by: by })
          .where("id", "=", orderId)
          .where("off_shelf_at", "is", null)
          .executeTakeFirst();
        return done.numUpdatedRows > 0n;
      }),

    nameForCounter: (orderId, name) =>
      asSystem(trx, async () => {
        await trx.updateTable("orders").set({ name_for_counter: name }).where("id", "=", orderId).execute();
      }),
    hideName: (orderId) =>
      asSystem(trx, async () => {
        await trx.updateTable("orders").set({ hides_name: true }).where("id", "=", orderId).execute();
      }),
    promise: (orderId, at) =>
      asSystem(trx, async () => {
        await trx.updateTable("orders").set({ ready_by: at }).where("id", "=", orderId).execute();
        await tellLockScreens(trx, theseOrders([orderId]), now());
        await wakeWidgets(trx, theseOrders([orderId]), now());
      }),
    keepUntil: (orderId, day) =>
      asSystem(trx, async () => {
        await trx.updateTable("orders").set({ hold_until: day }).where("id", "=", orderId).execute();
        await tellLockScreens(trx, theseOrders([orderId]), now());
      }),
    takeReadyBag: (variantId, bags) =>
      asSystem(trx, async () => {
        await sql`update product_variant set ready_quantity = greatest(ready_quantity - ${bags}, 0) where id = ${variantId}`.execute(
          trx,
        );
      }),

    takeFromShelf: (order) =>
      asSystem(trx, async () => {
        const stops = stopStore(trx, now);
        const gone: string[] = [];
        for (const item of order.items) {
          if (item.roastedOn === null) continue;
          // Stopped while they paid.
          if (await stops.isStopped(item.productId, item.roastedOn)) {
            gone.push(item.id);
            continue;
          }
          const taken = await trx
            .updateTable("product_variant")
            .set((e) => ({ ready_quantity: e("ready_quantity", "-", item.quantity) }))
            .where("id", "=", item.variantId)
            .where("ready_quantity", ">=", item.quantity)
            .where("ready_roasted_on", "=", item.roastedOn)
            .executeTakeFirst();
          if (taken.numUpdatedRows !== 1n) gone.push(item.id);
        }
        return gone;
      }),

    setAsideOf: (orderId) => asSystem(trx, () => setAsideOf(trx, orderId)),
    putBackOnShelf: (order) =>
      asSystem(trx, async () => {
        const stops = stopStore(trx, now);
        const setAside = await setAsideOf(trx, order.id);
        for (const item of order.items) {
          if (item.roastedOn === null || setAside.includes(item.id)) continue;
          // Nobody buys a bag of a stopped roast, also not one that somebody else has cancelled.
          if (await stops.isStopped(item.productId, item.roastedOn)) continue;
          await trx
            .updateTable("product_variant")
            .set((e) => ({ ready_quantity: e("ready_quantity", "+", item.quantity) }))
            .where("id", "=", item.variantId)
            .where("ready_roasted_on", "=", item.roastedOn)
            .execute();
        }
      }),

    withoutRoom: (order) =>
      asSystem(trx, async () => {
        const { rows } = await sql<{ id: string }>`
            select mine.id from order_item mine
            join roast r on r.id = mine.roast_id
            join product_variant mv on mv.id = mine.product_variant_id
            join product p on p.id = mv.product_id
            where mine.order_id = ${order.id}
              and (r.max_bags < (select sum(i.quantity) from order_item i join orders o on o.id = i.order_id
                                 where i.roast_id = r.id and o.status in ('placed', 'scheduled') and not o.is_test
                                   and o.replaces_order_id is null)
                   or p.max_bags_per_roast < (select sum(i.quantity) from order_item i
                                 join orders o on o.id = i.order_id
                                 join product_variant v on v.id = i.product_variant_id
                                 where i.roast_id = r.id and v.product_id = p.id
                                   and o.status in ('placed', 'scheduled') and not o.is_test
                                   and o.replaces_order_id is null))`.execute(trx);
        return rows.map((r) => r.id);
      }),

    owe: (order, amount) =>
      asSystem(trx, async () => {
        await trx
          .insertInto("order_transfer")
          .values({
            order_id: order.id,
            roastery_id: order.shop.id,
            amount_cents: amount,
            card_fee_cents: order.cardFee,
          })
          .execute();
      }),

    release: (orderId, at) =>
      asSystem(trx, async () => {
        const done = await trx
          .updateTable("order_transfer")
          .set({ released_at: at })
          .where("order_id", "=", orderId)
          .where("released_at", "is", null)
          .executeTakeFirst();
        return done.numUpdatedRows === 1n;
      }),

    takeBackRelease: (orderId) =>
      asSystem(trx, async () => {
        await trx
          .updateTable("order_transfer")
          .set({ released_at: null })
          .where("order_id", "=", orderId)
          .where("payout_id", "is", null)
          .execute();
      }),
  };
}

type EventArgs = Parameters<Orders["note"]>;

async function writeEvent(
  trx: Scoped,
  orderId: string,
  kind: EventArgs[1],
  at: Date,
  by: EventArgs[3],
  proof?: "name" | "code" | "qr" | "count",
  note?: string,
) {
  await trx
    .insertInto("order_event")
    .values({
      order_id: orderId,
      kind,
      occurred_at: at,
      actor_kind: by.kind,
      actor_user_id: by.kind === "system" ? null : by.userId,
      proof: proof ?? null,
      note: note ?? null,
    })
    .execute();
}

/** Today at this shop. */
export const todayAt = (now: Date, timeZone: string): PlainDate => localTime(now, timeZone).day;
export type { OrderStatus };
