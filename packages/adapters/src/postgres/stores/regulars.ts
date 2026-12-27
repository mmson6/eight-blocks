import {
  addDays,
  cents,
  type EveryWeeks,
  localTime,
  OUR_TIME_ZONE,
  plainDate,
  type RegularOrder,
  type Regulars,
  type Turn,
} from "@eightblocks/core";
import type { Selectable } from "kysely";
import { sql } from "kysely";
import type { Scoped } from "../actor";
import { asSystem } from "../roles";
import type { SubscriptionTable, SubscriptionTurnTable } from "../schema";

const OPEN = ["planned", "set_aside", "card_failed"] as const;

const regularOf = (s: Selectable<SubscriptionTable>, email: string): RegularOrder => ({
  id: s.id,
  person: { userId: s.user_id, email },
  shopId: s.roastery_id,
  variantId: s.product_variant_id,
  grind: s.grind,
  quantity: s.quantity,
  everyWeeks: s.every_weeks as EveryWeeks,
  get: s.fulfillment,
  addressId: s.address_id,
  name: s.name,
  card: { id: s.payment_method_ref, brand: s.card_brand, last4: s.card_last4 },
  anchor: s.anchor_on,
  agreed: { unit: cents(s.unit_cents), shipping: cents(s.shipping_cents) },
  status: s.status,
  paused: s.paused_because && { because: s.paused_because, until: s.paused_until },
  startedAt: s.agreed_at,
});

const turnOf = (t: Selectable<SubscriptionTurnTable>): Turn => ({
  id: t.id,
  plannedOn: t.planned_on,
  status: t.status,
  because: t.because,
  roastId: t.roast_id,
  roastOn: t.roast_on,
  chargeAt: t.charge_at,
  tellAt: t.tell_at,
  toldAt: t.told_at,
  checkoutId: t.checkout_id,
  round: t.round,
});

/** Regular orders. Only our server writes them, because each of these rows is a promise about money. */
export function regularStore(trx: Scoped): Regulars {
  const row = (id: string, userId?: string) => {
    let query = trx.selectFrom("subscription as s").selectAll("s").where("s.id", "=", id).forNoKeyUpdate();
    if (userId) query = query.where("s.user_id", "=", userId);
    return query.executeTakeFirst();
  };
  const twinOf = (
    r: {
      userId: string;
      variantId: string;
      grind: string;
      get: "pickup" | "shipping";
      addressId: string | null;
    },
    except?: string,
  ) => {
    let query = trx
      .selectFrom("subscription")
      .select("id")
      .where("user_id", "=", r.userId)
      .where("product_variant_id", "=", r.variantId)
      .where("grind", "=", r.grind)
      .where("fulfillment", "=", r.get)
      .where("status", "!=", "stopped")
      .where(sql<boolean>`address_id is not distinct from ${r.addressId}::uuid`);
    if (except) query = query.where("id", "!=", except);
    return query.executeTakeFirst();
  };

  return {
    get: (id, userId) =>
      asSystem(trx, async () => {
        const s = await row(id, userId);
        if (!s) return null;
        const user = await trx
          .selectFrom("auth_user")
          .select("email")
          .where("id", "=", s.user_id)
          .executeTakeFirst();
        return user ? regularOf(s, user.email) : null;
      }),

    twin: (r, except) => asSystem(trx, async () => (await twinOf(r, except))?.id ?? null),

    begin: (r) =>
      asSystem(trx, async () => {
        if (await twinOf({ ...r, userId: r.person.userId })) return null;
        const made = await trx
          .insertInto("subscription")
          .values({
            user_id: r.person.userId,
            roastery_id: r.shopId,
            product_variant_id: r.variantId,
            quantity: r.quantity,
            grind: r.grind,
            every_weeks: r.everyWeeks,
            fulfillment: r.get,
            address_id: r.addressId,
            payment_method_ref: r.card.id,
            card_brand: r.card.brand,
            card_last4: r.card.last4,
            name: r.name,
            anchor_on: r.anchor,
            unit_cents: r.agreed.unit,
            shipping_cents: r.agreed.shipping,
            agreed_terms: JSON.stringify(r.terms),
            agreed_at: r.at,
          })
          .onConflict((c) => c.doNothing())
          .returning("id")
          .executeTakeFirst();
        return made?.id ?? null;
      }),

    change: (id, c) =>
      asSystem(trx, async () => {
        await trx
          .updateTable("subscription")
          .set({
            ...(c.variantId === undefined ? {} : { product_variant_id: c.variantId }),
            ...(c.grind === undefined ? {} : { grind: c.grind }),
            ...(c.quantity === undefined ? {} : { quantity: c.quantity }),
            ...(c.everyWeeks === undefined ? {} : { every_weeks: c.everyWeeks }),
            ...(c.get === undefined ? {} : { fulfillment: c.get }),
            ...(c.addressId === undefined ? {} : { address_id: c.addressId }),
            ...(c.name === undefined ? {} : { name: c.name }),
            ...(c.card === undefined
              ? {}
              : { payment_method_ref: c.card.id, card_brand: c.card.brand, card_last4: c.card.last4 }),
            ...(c.anchor === undefined ? {} : { anchor_on: c.anchor }),
            ...(c.agreed === undefined
              ? {}
              : { unit_cents: c.agreed.unit, shipping_cents: c.agreed.shipping }),
            ...(c.terms === undefined
              ? {}
              : {
                  agreed_terms: sql`${JSON.stringify(c.terms)}::jsonb || jsonb_build_object('before', agreed_terms)`,
                }),
            ...(c.status === "active"
              ? { status: "active" as const, paused_because: null, paused_until: null }
              : {}),
            ...(c.paused
              ? { status: "paused" as const, paused_because: c.paused.because, paused_until: c.paused.until }
              : {}),
            ...(c.stopped
              ? {
                  status: "stopped" as const,
                  stopped_because: c.stopped.because,
                  stopped_at: c.stopped.at,
                  paused_because: null,
                  paused_until: null,
                }
              : {}),
          })
          .where("id", "=", id)
          .execute();
      }),

    ofPerson: (userId) =>
      asSystem(trx, async () => {
        const rows = await trx
          .selectFrom("subscription")
          .select("id")
          .where("user_id", "=", userId)
          .where("status", "!=", "stopped")
          .orderBy("agreed_at")
          .execute();
        return rows.map((r) => r.id);
      }),

    atShop: (shopId) =>
      asSystem(trx, async () => {
        const rows = await trx
          .selectFrom("subscription")
          .select("id")
          .where("roastery_id", "=", shopId)
          .where("status", "!=", "stopped")
          .orderBy("agreed_at")
          .execute();
        return rows.map((r) => r.id);
      }),

    uses: (userId, what) =>
      asSystem(trx, async () => {
        const query = trx
          .selectFrom("subscription")
          .select("id")
          .where("user_id", "=", userId)
          .where("status", "!=", "stopped");
        const found = await ("address" in what
          ? query.where("address_id", "=", what.address)
          : query.where("payment_method_ref", "=", what.card)
        ).executeTakeFirst();
        return found !== undefined;
      }),

    openTurn: (id) =>
      asSystem(trx, async () => {
        const t = await trx
          .selectFrom("subscription_turn")
          .selectAll()
          .where("subscription_id", "=", id)
          .where("status", "in", [...OPEN])
          .executeTakeFirst();
        return t ? turnOf(t) : null;
      }),

    lastRoast: (id) =>
      asSystem(trx, async () => {
        const t = await trx
          .selectFrom("subscription_turn")
          .select(["planned_on", "roast_on"])
          .where("subscription_id", "=", id)
          .where("status", "=", "charged")
          .orderBy("planned_on", "desc")
          .limit(1)
          .executeTakeFirst();
        return t ? { plannedOn: t.planned_on, roastOn: t.roast_on } : null;
      }),

    onItsWay: (id) =>
      asSystem(trx, async () => {
        const o = await trx
          .selectFrom("subscription_turn as t")
          .innerJoin("orders as o", "o.id", "t.order_id")
          .select("o.number")
          .where("t.subscription_id", "=", id)
          .where("o.status", "in", ["placed", "scheduled", "roasted", "ready", "shipped"])
          .orderBy("o.created_at", "desc")
          .limit(1)
          .executeTakeFirst();
        return o?.number ?? null;
      }),

    turnsFrom: (id, day) =>
      asSystem(trx, async () => {
        const rows = await trx
          .selectFrom("subscription_turn")
          .selectAll()
          .where("subscription_id", "=", id)
          .where("planned_on", ">=", day)
          .orderBy("planned_on")
          .execute();
        return rows.map(turnOf);
      }),

    cardFails: (id) =>
      asSystem(trx, async () => {
        const rows = await trx
          .selectFrom("subscription_turn")
          .select(["status", "because"])
          .where("subscription_id", "=", id)
          .where("status", "in", ["charged", "skipped"])
          // What somebody skipped for later says nothing about the card.
          .where((e) => e.or([e("because", "is", null), e("because", "!=", "customer")]))
          .orderBy("planned_on", "desc")
          .limit(10)
          .execute();
        const other = rows.findIndex((t) => t.because !== "card");
        return other === -1 ? rows.length : other;
      }),

    addTurn: (regularId, t) =>
      asSystem(trx, async () => {
        const { id } = await trx
          .insertInto("subscription_turn")
          .values({
            subscription_id: regularId,
            planned_on: t.plannedOn,
            status: t.status,
            because: t.because,
            roast_id: t.roastId,
            roast_on: t.roastOn,
            charge_at: t.chargeAt,
            tell_at: t.tellAt,
            told_at: t.toldAt,
            checkout_id: t.checkoutId,
            order_id: t.orderId ?? null,
          })
          .returning("id")
          .executeTakeFirstOrThrow();
        return id;
      }),

    saveTurn: (id, t) =>
      asSystem(trx, async () => {
        const change = {
          ...(t.status === undefined ? {} : { status: t.status }),
          ...(t.because === undefined ? {} : { because: t.because }),
          ...(t.roastId === undefined ? {} : { roast_id: t.roastId }),
          ...(t.roastOn === undefined ? {} : { roast_on: t.roastOn }),
          ...(t.chargeAt === undefined ? {} : { charge_at: t.chargeAt }),
          ...(t.tellAt === undefined ? {} : { tell_at: t.tellAt }),
          ...(t.toldAt === undefined ? {} : { told_at: t.toldAt }),
          ...(t.checkoutId === undefined ? {} : { checkout_id: t.checkoutId }),
          ...(t.round === undefined ? {} : { round: t.round }),
          ...(t.orderId === undefined ? {} : { order_id: t.orderId }),
        };
        if (Object.keys(change).length === 0) return;
        await trx.updateTable("subscription_turn").set(change).where("id", "=", id).execute();
      }),

    dropTurn: (id) =>
      asSystem(trx, async () => {
        await trx.deleteFrom("subscription_turn").where("id", "=", id).execute();
      }),

    turnOf: (checkoutId) =>
      asSystem(trx, async () => {
        const t = await trx
          .selectFrom("subscription_turn")
          .select(["id", "subscription_id"])
          .where("checkout_id", "=", checkoutId)
          .where("status", "in", [...OPEN])
          .executeTakeFirst();
        return t ? { regularId: t.subscription_id, turnId: t.id } : null;
      }),

    due: (now) =>
      asSystem(trx, async () => {
        const known = addDays(localTime(now, OUR_TIME_ZONE).day, 28);
        const { rows } = await sql<{ id: string; what: "plan" | "tell" | "charge" | "over" | "goOn" }>`
          select s.id, case
              when s.status = 'paused' then 'goOn'
              when t.status = 'set_aside' and t.charge_at <= ${now} then 'charge'
              when t.status = 'card_failed' and t.charge_at <= ${now} then 'over'
              when t.id is null or (t.roast_id is null and t.planned_on <= ${known})
                or (t.charge_at > ${now} and (r.status <> 'open' or r.cutoff_at <> t.charge_at or r.roast_on <> t.roast_on))
                then 'plan'
              when t.status = 'planned' and t.tell_at <= ${now} then 'tell'
            end as what
          from subscription s
          left join subscription_turn t on t.subscription_id = s.id and t.status in ('planned', 'set_aside', 'card_failed')
          left join roast r on r.id = t.roast_id
          where s.status = 'active' or (s.status = 'paused' and s.paused_until <= ${plainDate(addDays(localTime(now, OUR_TIME_ZONE).day, 5))})
          order by coalesce(t.charge_at, t.tell_at), s.id`.execute(trx);
        const of = (what: string) => rows.filter((x) => x.what === what).map((x) => x.id);
        return {
          plan: of("plan"),
          tell: of("tell"),
          charge: of("charge"),
          over: of("over"),
          goOn: of("goOn"),
        };
      }),
  };
}
