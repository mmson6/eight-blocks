import {
  addDays,
  type BillPart,
  CERTIFICATE_MONTHS,
  CERTIFICATE_WARNING_DAYS,
  type Company,
  type CompanyInvite,
  cents,
  type EveryWeeks,
  localTime,
  OUR_TIME_ZONE,
  type Place,
  type PriceRow,
  plainDate,
  type ShopOffer,
  type TakenOut,
  type WholesaleAccount,
  type WholesaleBill,
  type WholesaleBook,
  type WholesaleCredit,
  type WholesaleLine,
  type WholesaleOrder,
  type WholesaleRegular,
} from "@eightblocks/core";
import { type Selectable, sql } from "kysely";
import type { Scoped } from "../actor";
import { changesNothing } from "../changes";
import { loadMenu } from "../menu";
import { asSystem } from "../roles";
import type {
  CompanyInviteTable,
  CompanyTable,
  WholesaleAccountTable,
  WholesaleBillTable,
  WholesaleCoffeeTable,
  WholesaleOrderLineTable,
  WholesaleOrderTable,
  WholesaleRegularTable,
  WholesaleShopTable,
} from "../schema";
import { slugOf } from "../slug";

// Businesses that buy 5 lb bags (docs/WHOLESALE.md). Only the server writes and reads here, after it has asked who that is.

const companyFrom = (c: Selectable<CompanyTable>): Company => ({
  id: c.id,
  slug: c.slug,
  marketId: c.market_id,
  name: c.name,
  kind: c.kind,
  drinkers: c.drinkers,
  sellsItOn: c.sells_it_on,
  address: { street: c.street, unit: c.unit, city: c.city, region: c.region, postalCode: c.postal_code },
  at: c.lat !== null && c.lng !== null ? { lat: c.lat, lng: c.lng } : null,
  deliverNote: c.deliver_note,
  email: c.email,
  phone: c.phone,
  grind: c.grind,
  certificate:
    c.certificate_key && c.certificate_sent_at
      ? { key: c.certificate_key, sentAt: c.certificate_sent_at }
      : null,
});

const inviteFrom = (i: Selectable<CompanyInviteTable>): CompanyInvite => ({
  id: i.id,
  companyId: i.company_id,
  email: i.email,
  fromShop: i.from_shop,
  invitedBy: i.invited_by,
  acceptedAt: i.accepted_at,
});

const offerFrom = (o: Selectable<WholesaleShopTable>): ShopOffer => ({
  shopId: o.roastery_id,
  takesNew: o.takes_new,
  deliversMiles: o.delivers_miles,
  ships: o.ships,
  pickup: o.pickup,
  samples: o.samples,
  howToPay: o.how_to_pay,
  rates: { firstBps: o.first_bps, laterBps: o.later_bps, firstMonths: o.first_months },
});

const rowFrom = (r: Selectable<WholesaleCoffeeTable>): PriceRow => ({
  id: r.id,
  shopId: r.roastery_id,
  productId: r.product_id,
  name: r.name,
  price: r.price_cents === null ? null : cents(r.price_cents),
  onlyFor: r.only_account_id,
});

const accountFrom = (a: Selectable<WholesaleAccountTable>): WholesaleAccount => ({
  id: a.id,
  shopId: a.roastery_id,
  companyId: a.company_id,
  status: a.status,
  broughtBy: a.brought_by,
  pays: a.pays,
  payDays: a.pay_days,
  rates: { firstBps: a.first_bps, laterBps: a.later_bps, firstUntil: a.first_until },
  certificateFrom: a.certificate_from,
  certificateKey: a.certificate_key,
  toldEndOf: a.told_end_of,
  note: a.note,
  askedWords: a.asked_words,
  askedAt: a.asked_at,
  openedAt: a.opened_at,
});

/** The roast of a line `l` of an order `o` is stopped. */
export const isStoppedLine = sql<boolean>`exists (select 1 from batch_stop s where s.product_id = l.product_id
  and s.roasted_on = coalesce(l.roasted_on, o.roast_on) and s.reopened_at is null)`;
type LineRow = Selectable<WholesaleOrderLineTable> & { readonly is_stopped: boolean };
const lineOf = (l: LineRow): WholesaleLine => ({
  rowId: l.coffee_id,
  productId: l.product_id,
  name: l.name,
  bags: l.bags,
  grams: l.grams,
  price: cents(l.price_cents),
  roasted: l.roasted_on && l.said_roasted_at && { on: l.roasted_on, at: l.said_roasted_at },
  stopId: l.stop_id,
  isStopped: l.is_stopped,
});

/** As it lies in the table: a line, and the stop that has taken it out. */
interface TakenOutRow {
  readonly stop: string;
  readonly kind: TakenOut["kind"];
  readonly day: string;
  readonly row: string;
  readonly product: string | null;
  readonly name: string;
  readonly bags: number;
  readonly grams: number;
  readonly cents: number;
  readonly said: string | null;
}
const takenOutFrom = (json: unknown): TakenOut[] =>
  (json as readonly TakenOutRow[]).map((t) => ({
    stopId: t.stop,
    kind: t.kind,
    roastedOn: plainDate(t.day),
    line: {
      rowId: t.row,
      productId: t.product,
      name: t.name,
      bags: t.bags,
      grams: t.grams,
      price: cents(t.cents),
      roasted: t.said === null ? null : { on: plainDate(t.day), at: new Date(t.said) },
    },
  }));
const takenOutRow = ({ stopId, kind, roastedOn, line: l }: TakenOut): TakenOutRow => ({
  stop: stopId,
  kind,
  day: roastedOn,
  row: l.rowId,
  product: l.productId,
  name: l.name,
  bags: l.bags,
  grams: l.grams,
  cents: l.price,
  said: l.roasted?.at.toISOString() ?? null,
});

const orderFrom = (o: Selectable<WholesaleOrderTable>, lines: readonly LineRow[]): WholesaleOrder => ({
  id: o.id,
  number: o.number,
  accountId: o.account_id,
  shopId: o.roastery_id,
  companyId: o.company_id,
  kind: o.kind,
  status: o.status,
  regularId: o.regular_id,
  plannedOn: o.planned_on,
  roastId: o.roast_id,
  roastOn: o.roast_on,
  openUntil: o.open_until,
  getsThere: o.gets_there,
  goesOutOn: o.goes_out_on,
  grind: o.grind,
  shipTo: o.ship_to as unknown as WholesaleOrder["shipTo"],
  event: o.event_on && { on: o.event_on, people: o.people },
  words: o.words,
  lines: lines.filter((l) => l.order_id === o.id).map(lineOf),
  takenOut: takenOutFrom(o.taken_out),
  coffee: cents(o.coffee_cents),
  taxBps: o.tax_bps,
  tax: cents(o.tax_cents),
  taxFiledBy: o.tax_filed_by,
  feeBps: o.fee_bps,
  fee: cents(o.fee_cents),
  placedBy: o.placed_by,
  placedAt: o.placed_at,
  toldAt: o.told_at,
  askedOutAt: o.asked_out_at,
  outAt: o.out_at,
  tracking: o.tracking,
  ended: o.ended_at && o.ended_by && { at: o.ended_at, by: o.ended_by, because: o.because },
  billId: o.bill_id,
  createdAt: o.created_at,
});

const billFrom = (b: Selectable<WholesaleBillTable>): WholesaleBill => ({
  id: b.id,
  number: b.number,
  companyId: b.company_id,
  shopId: b.roastery_id,
  month: b.month,
  status: b.status,
  issuedOn: b.issued_on,
  dueOn: b.due_on,
  paymentId: b.payment_id,
  paymentTry: b.payment_try,
  payingSince: b.paying_since,
  onItsWayAt: b.on_its_way_at,
  paidAt: b.paid_at,
  paidWith: b.paid_with,
  remindedAt: b.reminded_at,
  reminders: b.reminders,
  createdAt: b.created_at,
});

/** Only what somebody named: `undefined` leaves a column as it is. */
const only = <T extends Record<string, unknown>>(
  set: T,
): Partial<{ [K in keyof T]: Exclude<T[K], undefined> }> =>
  Object.fromEntries(Object.entries(set).filter(([, v]) => v !== undefined)) as never;

export function wholesaleStore(trx: Scoped, now: () => Date): WholesaleBook {
  const linesOf = async (ids: readonly string[]) =>
    ids.length === 0
      ? []
      : trx
          .selectFrom("wholesale_order_line as l")
          .innerJoin("wholesale_order as o", "o.id", "l.order_id")
          .selectAll("l")
          .select(isStoppedLine.as("is_stopped"))
          .where("l.order_id", "in", [...ids])
          .orderBy("l.id")
          .execute();
  const withLines = async (rows: readonly Selectable<WholesaleOrderTable>[]): Promise<WholesaleOrder[]> => {
    const lines = await linesOf(rows.map((r) => r.id));
    return rows.map((r) => orderFrom(r, lines));
  };
  const writeLines = async (orderId: string, lines: readonly WholesaleLine[]) => {
    if (lines.length === 0) return;
    await trx
      .insertInto("wholesale_order_line")
      .values(
        lines.map((l) => ({
          order_id: orderId,
          coffee_id: l.rowId,
          product_id: l.productId,
          name: l.name,
          bags: l.bags,
          grams: l.grams,
          price_cents: l.price,
          roasted_on: l.roasted?.on ?? null,
          said_roasted_at: l.roasted?.at ?? null,
          stop_id: l.stopId ?? null,
        })),
      )
      .execute();
  };
  const regularsFrom = async (
    rows: readonly Selectable<WholesaleRegularTable>[],
  ): Promise<WholesaleRegular[]> => {
    if (rows.length === 0) return [];
    const lines = await trx
      .selectFrom("wholesale_regular_line")
      .selectAll()
      .where(
        "regular_id",
        "in",
        rows.map((r) => r.id),
      )
      .orderBy("coffee_id")
      .execute();
    return rows.map((r) => ({
      id: r.id,
      accountId: r.account_id,
      shopId: r.roastery_id,
      companyId: r.company_id,
      everyWeeks: r.every_weeks as EveryWeeks,
      anchor: r.anchor_on,
      status: r.status,
      pausedUntil: r.paused_until,
      lines: lines.filter((l) => l.regular_id === r.id).map((l) => ({ rowId: l.coffee_id, bags: l.bags })),
    }));
  };
  /**
   * Accounts, orders, regular orders and bills belong to a company, and whoever changes one of them holds the company first. So two
   * changes for the same business come one after the other, and never wait for each other in a circle.
   */
  async function hold<R extends { readonly company_id: string }>(
    find: () => Promise<R | undefined>,
  ): Promise<R | undefined> {
    const seen = await find();
    if (!seen) return undefined;
    await trx.selectFrom("company").select("id").where("id", "=", seen.company_id).forNoKeyUpdate().execute();
    // As it is now: it can have changed while we waited, and two companies can have become one.
    const now = await find();
    return now && now.company_id !== seen.company_id ? hold(find) : now;
  }
  /** "fullerton-studio", and "fullerton-studio-2" for the next one of this name. */
  async function freeSlug(name: string): Promise<string> {
    const base = slugOf(name, "business");
    const { rows } = await sql<{ slug: string }>`
      select slug from company where slug = ${base} or slug ~ ${`^${base}-[0-9]+$`}`.execute(trx);
    const taken = new Set(rows.map((r) => r.slug));
    if (!taken.has(base)) return base;
    let n = 2;
    while (taken.has(`${base}-${n}`)) n++;
    return `${base}-${n}`;
  }

  return {
    settings: (marketId) =>
      asSystem(trx, async () => {
        const m = await trx
          .selectFrom("market")
          .selectAll()
          .where("id", "=", marketId)
          .executeTakeFirstOrThrow();
        return {
          firstBps: m.wholesale_first_bps,
          laterBps: m.wholesale_later_bps,
          firstMonths: m.wholesale_first_months,
          card: { rateBps: m.card_rate_bps, fixed: cents(m.card_fixed_cents) },
          bank: { rateBps: m.bank_rate_bps, most: cents(m.bank_max_cents) },
          timeZone: m.timezone,
          currency: m.currency,
        };
      }),
    marketOf: (slug) =>
      asSystem(trx, async () => {
        const m = await trx
          .selectFrom("market")
          .select(["id", "shipping_regions", "center_region"])
          .where("slug", "=", slug)
          .executeTakeFirst();
        return m ? { id: m.id, shipsTo: m.shipping_regions, region: m.center_region } : null;
      }),
    resaleForm: (region, on) =>
      asSystem(trx, async () => {
        const rule = await trx
          .selectFrom("sales_tax_rule")
          .select("resale_form")
          .where("region", "=", region)
          .where("valid_from", "<=", on)
          .orderBy("valid_from", "desc")
          .executeTakeFirst();
        return rule?.resale_form || null;
      }),
    shopOf: (slug) =>
      asSystem(trx, async () => {
        const r = await trx.selectFrom("roastery").select("id").where("slug", "=", slug).executeTakeFirst();
        return r?.id ?? null;
      }),
    placeOf: (postalCode) =>
      asSystem(trx, async (): Promise<Place | null> => {
        const area = await trx
          .selectFrom("postal_area")
          .select(["lat", "lng"])
          .where("postal_code", "=", postalCode.slice(0, 5))
          .executeTakeFirst();
        return area && area.lat !== null && area.lng !== null ? { lat: area.lat, lng: area.lng } : null;
      }),
    menu: (shopIds) =>
      asSystem(trx, async () =>
        shopIds.length === 0 ? [] : loadMenu(trx, now(), { roasteryIds: shopIds, everything: true }),
      ),

    // ---- companies --------------------------------------------------------------------------------

    company: (ref, member) =>
      asSystem(trx, async () => {
        let query = trx.selectFrom("company as c").selectAll("c").forNoKeyUpdate();
        query = "id" in ref ? query.where("c.id", "=", ref.id) : query.where("c.slug", "=", ref.slug);
        if (member !== undefined)
          query = query.where((e) =>
            e.exists(
              e
                .selectFrom("company_member as m")
                .select("m.user_id")
                .whereRef("m.company_id", "=", "c.id")
                .where("m.user_id", "=", member),
            ),
          );
        const c = await query.executeTakeFirst();
        return c ? companyFrom(c) : null;
      }),
    holdAll: (of) =>
      asSystem(trx, async () => {
        const which =
          "orders" in of
            ? sql`select company_id from wholesale_order where number = any (${[...of.orders]})`
            : "shopId" in of
              ? sql`select company_id from wholesale_account where roastery_id = ${of.shopId}`
              : sql`select company_id from company_member where user_id = ${of.userId}`;
        await sql`select id from company where id in (${which}) order by id for no key update`.execute(trx);
      }),
    companiesOf: (userId) =>
      asSystem(trx, async () => {
        const rows = await trx
          .selectFrom("company as c")
          .innerJoin("company_member as m", "m.company_id", "c.id")
          .selectAll("c")
          .where("m.user_id", "=", userId)
          .orderBy("m.joined_at")
          .execute();
        return rows.map(companyFrom);
      }),
    addCompany: (c, at) =>
      asSystem(trx, async () => {
        const row = await trx
          .insertInto("company")
          .values({
            market_id: c.marketId,
            slug: await freeSlug(c.name),
            name: c.name,
            kind: c.kind,
            drinkers: c.drinkers,
            sells_it_on: c.sellsItOn,
            street: c.address.street,
            unit: c.address.unit,
            city: c.address.city,
            region: c.address.region.toUpperCase(),
            postal_code: c.address.postalCode,
            lat: c.at?.lat ?? null,
            lng: c.at?.lng ?? null,
            deliver_note: c.deliverNote,
            email: c.email,
            phone: c.phone,
            grind: c.grind,
            created_at: at,
          })
          .returningAll()
          .executeTakeFirstOrThrow();
        return companyFrom(row);
      }),
    saveCompany: (id, c) =>
      asSystem(trx, async () => {
        const set = only({
          name: c.name,
          kind: c.kind,
          drinkers: c.drinkers,
          sells_it_on: c.sellsItOn,
          street: c.address?.street,
          unit: c.address?.unit,
          city: c.address?.city,
          region: c.address?.region.toUpperCase(),
          postal_code: c.address?.postalCode,
          lat: c.at === undefined ? undefined : (c.at?.lat ?? null),
          lng: c.at === undefined ? undefined : (c.at?.lng ?? null),
          deliver_note: c.deliverNote,
          email: c.email,
          phone: c.phone,
          grind: c.grind,
          certificate_key: c.certificate === undefined ? undefined : (c.certificate?.key ?? null),
          certificate_sent_at: c.certificate === undefined ? undefined : (c.certificate?.sentAt ?? null),
        });
        if (!changesNothing(set)) await trx.updateTable("company").set(set).where("id", "=", id).execute();
      }),
    people: (companyId) =>
      asSystem(trx, async () => {
        const rows = await trx
          .selectFrom("company_member as m")
          .innerJoin("auth_user as u", "u.id", "m.user_id")
          .select(["m.user_id", "u.email", "u.name"])
          .where("m.company_id", "=", companyId)
          .orderBy("m.joined_at")
          .execute();
        return rows.map((r) => ({ userId: r.user_id, email: r.email, name: r.name || null }));
      }),
    addPerson: (companyId, userId, at) =>
      asSystem(trx, async () => {
        await trx
          .insertInto("company_member")
          .values({ company_id: companyId, user_id: userId, joined_at: at })
          .onConflict((c) => c.doNothing())
          .execute();
      }),
    removePerson: (companyId, userId) =>
      asSystem(trx, async () => {
        await trx
          .deleteFrom("company_member")
          .where("company_id", "=", companyId)
          .where("user_id", "=", userId)
          .execute();
      }),
    invite: (o) =>
      asSystem(trx, async () => {
        const known = await trx
          .selectFrom("company_invite")
          .select("id")
          .where("company_id", "=", o.companyId)
          .where("email", "=", o.email)
          .where("accepted_at", "is", null)
          .executeTakeFirst();
        if (known) return known.id;
        const row = await trx
          .insertInto("company_invite")
          .values({
            company_id: o.companyId,
            email: o.email,
            from_shop: o.fromShop,
            invited_by: o.invitedBy,
            made_at: o.at,
          })
          .returning("id")
          .executeTakeFirstOrThrow();
        return row.id;
      }),
    invitation: (id) =>
      asSystem(trx, async () => {
        const row = await hold(() =>
          trx.selectFrom("company_invite").selectAll().where("id", "=", id).executeTakeFirst(),
        );
        return row ? inviteFrom(row) : null;
      }),
    invitations: (companyId) =>
      asSystem(trx, async () => {
        const rows = await trx
          .selectFrom("company_invite")
          .selectAll()
          .where("company_id", "=", companyId)
          .where("accepted_at", "is", null)
          .orderBy("made_at")
          .execute();
        return rows.map(inviteFrom);
      }),
    join: (from, to) =>
      asSystem(trx, async () => {
        // A month of which both have a bill that still grows becomes one bill.
        const { rows: pairs } = await sql<{ old: string; into: string }>`
          select a.id as old, b.id as "into" from wholesale_bill a
          join wholesale_bill b on b.company_id = ${to}::uuid and b.status = 'open' and b.month = a.month
            and b.roastery_id is not distinct from a.roastery_id
          where a.company_id = ${from}::uuid and a.status = 'open'`.execute(trx);
        for (const { old, into } of pairs) {
          await trx
            .updateTable("wholesale_order")
            .set({ bill_id: into })
            .where("bill_id", "=", old)
            .execute();
          await trx
            .updateTable("wholesale_credit")
            .set({ bill_id: into })
            .where("bill_id", "=", old)
            .execute();
          await trx.deleteFrom("wholesale_bill").where("id", "=", old).execute();
        }
        for (const table of [
          "wholesale_order",
          "wholesale_regular",
          "wholesale_credit",
          "wholesale_bill",
          "wholesale_account",
        ] as const)
          await trx.updateTable(table).set({ company_id: to }).where("company_id", "=", from).execute();
        // The link in their email still leads somewhere.
        await trx
          .updateTable("company_invite")
          .set({ company_id: to })
          .where("company_id", "=", from)
          .where("accepted_at", "is not", null)
          .execute();
        await trx.deleteFrom("company").where("id", "=", from).execute();
      }),
    acceptInvite: (id, at) =>
      asSystem(trx, async () => {
        await trx.updateTable("company_invite").set({ accepted_at: at }).where("id", "=", id).execute();
      }),
    dropInvite: (id) =>
      asSystem(trx, async () => {
        await trx.deleteFrom("company_invite").where("id", "=", id).execute();
      }),

    // ---- what roasters offer ----------------------------------------------------------------------

    offer: (shopId) =>
      asSystem(trx, async () => {
        const row = await trx
          .selectFrom("wholesale_shop")
          .selectAll()
          .where("roastery_id", "=", shopId)
          .executeTakeFirst();
        return row ? offerFrom(row) : null;
      }),
    offers: (marketId) =>
      asSystem(trx, async () => {
        const rows = await trx
          .selectFrom("wholesale_shop as w")
          .innerJoin("roastery as r", "r.id", "w.roastery_id")
          .selectAll("w")
          .where("r.market_id", "=", marketId)
          .where("r.takes_orders", "=", true)
          .execute();
        return rows.map(offerFrom);
      }),
    saveOffer: (o, by, at, agreed) =>
      asSystem(trx, async () => {
        const set = {
          takes_new: o.takesNew,
          delivers_miles: o.deliversMiles,
          ships: o.ships,
          pickup: o.pickup,
          samples: o.samples,
          how_to_pay: o.howToPay,
          updated_at: at,
        };
        const said = {
          first_bps: o.rates.firstBps,
          later_bps: o.rates.laterBps,
          first_months: o.rates.firstMonths,
          agreed_by: by,
          agreed_at: at,
        };
        await trx
          .insertInto("wholesale_shop")
          .values({ roastery_id: o.shopId, ...set, ...said })
          .onConflict((c) => c.column("roastery_id").doUpdateSet(agreed ? { ...set, ...said } : set))
          .execute();
      }),
    rows: (shopIds) =>
      asSystem(trx, async () => {
        if (shopIds.length === 0) return [];
        const rows = await trx
          .selectFrom("wholesale_coffee")
          .selectAll()
          .where("roastery_id", "in", [...shopIds])
          .where("removed_at", "is", null)
          .orderBy("only_account_id", (o) => o.asc().nullsFirst())
          .orderBy("sort_order")
          .orderBy("created_at")
          .orderBy("name")
          .execute();
        return rows.map(rowFrom);
      }),
    names: (rowIds) =>
      asSystem(trx, async () => {
        if (rowIds.length === 0) return {};
        const rows = await trx
          .selectFrom("wholesale_coffee as w")
          .leftJoin("product as p", "p.id", "w.product_id")
          .select((e) => ["w.id", e.fn.coalesce("p.name", "w.name").as("name")])
          .where("w.id", "in", [...rowIds])
          .execute();
        return Object.fromEntries(rows.map((r) => [r.id, r.name]));
      }),
    addRow: (r, at) =>
      asSystem(trx, async () => {
        const { place } = await trx
          .selectFrom("wholesale_coffee")
          .select((e) => e.fn.coalesce(e.fn.max("sort_order"), e.val(0)).as("place"))
          .where("roastery_id", "=", r.shopId)
          .executeTakeFirstOrThrow();
        const row = await trx
          .insertInto("wholesale_coffee")
          .values({
            roastery_id: r.shopId,
            product_id: r.productId,
            name: r.name,
            price_cents: r.price,
            only_account_id: r.onlyFor,
            sort_order: Number(place) + 1,
            created_at: at,
          })
          .returning("id")
          .executeTakeFirstOrThrow();
        return row.id;
      }),
    saveRow: (id, change) =>
      asSystem(trx, async () => {
        const set = only({ name: change.name, price_cents: change.price });
        if (!changesNothing(set))
          await trx.updateTable("wholesale_coffee").set(set).where("id", "=", id).execute();
      }),
    removeRow: (id, at) =>
      asSystem(trx, async () => {
        await trx.updateTable("wholesale_coffee").set({ removed_at: at }).where("id", "=", id).execute();
      }),
    ownPrices: (accountIds) =>
      asSystem(trx, async () => {
        if (accountIds.length === 0) return [];
        const rows = await trx
          .selectFrom("wholesale_own_price")
          .selectAll()
          .where("account_id", "in", [...accountIds])
          .execute();
        return rows.map((r) => ({
          accountId: r.account_id,
          rowId: r.coffee_id,
          price: cents(r.price_cents),
        }));
      }),
    setOwnPrice: (o) =>
      asSystem(trx, async () => {
        if (o.price === null) {
          await trx
            .deleteFrom("wholesale_own_price")
            .where("account_id", "=", o.accountId)
            .where("coffee_id", "=", o.rowId)
            .execute();
          return;
        }
        const price = o.price;
        await trx
          .insertInto("wholesale_own_price")
          .values({
            account_id: o.accountId,
            coffee_id: o.rowId,
            roastery_id: o.shopId,
            price_cents: price,
          })
          .onConflict((c) => c.columns(["account_id", "coffee_id"]).doUpdateSet({ price_cents: price }))
          .execute();
      }),

    // ---- accounts ---------------------------------------------------------------------------------

    account: (ref) =>
      asSystem(trx, async () => {
        const all = trx.selectFrom("wholesale_account").selectAll();
        const query =
          "id" in ref
            ? all.where("id", "=", ref.id)
            : all.where("roastery_id", "=", ref.shopId).where("company_id", "=", ref.companyId);
        const row = await hold(() => query.executeTakeFirst());
        return row ? accountFrom(row) : null;
      }),
    accounts: (of) =>
      asSystem(trx, async () => {
        let query = trx.selectFrom("wholesale_account").selectAll();
        query =
          "shopId" in of
            ? query.where("roastery_id", "=", of.shopId)
            : query.where("company_id", "=", of.companyId);
        return (await query.orderBy("asked_at").execute()).map(accountFrom);
      }),
    addAccount: (a) =>
      asSystem(trx, async () => {
        const row = await trx
          .insertInto("wholesale_account")
          .values({
            roastery_id: a.shopId,
            company_id: a.companyId,
            status: a.status,
            brought_by: a.broughtBy,
            pays: a.pays,
            pay_days: a.payDays,
            first_bps: a.rates.firstBps,
            later_bps: a.rates.laterBps,
            first_until: a.rates.firstUntil,
            certificate_from: a.certificateFrom,
            certificate_key: a.certificateKey,
            told_end_of: a.toldEndOf,
            note: a.note,
            asked_words: a.askedWords,
            asked_at: a.askedAt,
            opened_at: a.openedAt,
          })
          .returning("id")
          .executeTakeFirstOrThrow();
        return row.id;
      }),
    saveAccount: (id, a) =>
      asSystem(trx, async () => {
        const set = only({
          status: a.status,
          brought_by: a.broughtBy,
          pays: a.pays,
          pay_days: a.payDays,
          first_bps: a.rates?.firstBps,
          later_bps: a.rates?.laterBps,
          first_until: a.rates?.firstUntil,
          certificate_from: a.certificateFrom,
          certificate_key: a.certificateKey,
          told_end_of: a.toldEndOf,
          note: a.note,
          opened_at: a.openedAt,
          ended_at: a.endedAt,
        });
        if (!changesNothing(set))
          await trx.updateTable("wholesale_account").set(set).where("id", "=", id).execute();
      }),

    // ---- orders -----------------------------------------------------------------------------------

    order: (ref) =>
      asSystem(trx, async () => {
        const all = trx.selectFrom("wholesale_order").selectAll();
        const query = "id" in ref ? all.where("id", "=", ref.id) : all.where("number", "=", ref.number);
        const row = await hold(() => query.executeTakeFirst());
        return row ? ((await withLines([row]))[0] ?? null) : null;
      }),
    orders: (o) =>
      asSystem(trx, async () => {
        if (o.billIds?.length === 0) return [];
        let query = trx.selectFrom("wholesale_order").selectAll();
        if (o.shopId) query = query.where("roastery_id", "=", o.shopId);
        if (o.companyId) query = query.where("company_id", "=", o.companyId);
        if (o.accountId) query = query.where("account_id", "=", o.accountId);
        if (o.billIds) query = query.where("bill_id", "in", [...o.billIds]);
        if (o.roastId) query = query.where("roast_id", "=", o.roastId);
        if (o.statuses) query = query.where("status", "in", [...o.statuses]);
        query = o.billIds
          ? query.orderBy("out_at").orderBy("number")
          : query.orderBy("created_at", "desc").orderBy("number", "desc");
        if (o.last) query = query.limit(o.last);
        return withLines(await query.execute());
      }),
    withCoffee: (o) =>
      asSystem(trx, async () => {
        const rows = await trx
          .selectFrom("wholesale_order as o")
          .selectAll("o")
          .where("o.roastery_id", "=", o.shopId)
          .where("o.status", "in", ["placed", "out"])
          .where((e) =>
            e.exists(
              e
                .selectFrom("wholesale_order_line as l")
                .select("l.id")
                .whereRef("l.order_id", "=", "o.id")
                .where("l.product_id", "=", o.productId)
                .where(sql<boolean>`coalesce(l.roasted_on, o.roast_on) = ${o.roastedOn}`),
            ),
          )
          .orderBy("o.number")
          .execute();
        return withLines(rows);
      }),
    sayRoasted: ({ roastId, of, on, at }) =>
      asSystem(trx, async () => {
        await sql`select id from company where id in (select company_id from wholesale_order where roast_id = ${roastId})
          order by id for no key update`.execute(trx);
        const waits = sql`l.roasted_on is null and o.id = l.order_id and o.roast_id = ${roastId} and o.status in ('placed', 'out')`;
        const { rows } = await sql<{ product: string | null }>`
          update wholesale_order_line l set roasted_on = ${on}, said_roasted_at = ${at} from wholesale_order o
          where ${waits} and (${of === null} or coalesce(l.product_id, l.coffee_id) = any (${[...(of ?? [])]}::uuid[]))
          returning l.product_id as product`.execute(trx);
        const left = await sql<{ n: number }>`
          select count(*)::int as n from wholesale_order_line l, wholesale_order o where ${waits}`.execute(
          trx,
        );
        return {
          coffees: [...new Set(rows.flatMap((r) => r.product ?? []))],
          left: left.rows[0]?.n ?? 0,
        };
      }),
    takeRoastedBack: ({ roastId, since }) =>
      asSystem(trx, async () => {
        const { rows } = await sql`
          update wholesale_order_line l set roasted_on = null, said_roasted_at = null from wholesale_order o
          where o.id = l.order_id and o.roast_id = ${roastId} and l.said_roasted_at >= ${since}
            and not exists (select 1 from batch_stop s
              where s.product_id = l.product_id and s.roasted_on = l.roasted_on and s.reopened_at is null)
          returning l.id`.execute(trx);
        return rows.length;
      }),
    addOrder: (o) =>
      asSystem(trx, async () => {
        const row = await trx
          .insertInto("wholesale_order")
          .values({
            account_id: o.accountId,
            roastery_id: o.shopId,
            company_id: o.companyId,
            kind: o.kind,
            status: o.status,
            regular_id: o.regularId,
            planned_on: o.plannedOn,
            roast_id: o.roastId,
            roast_on: o.roastOn,
            open_until: o.openUntil,
            gets_there: o.getsThere,
            goes_out_on: o.goesOutOn,
            grind: o.grind,
            ship_to: JSON.stringify(o.shipTo),
            event_on: o.event?.on ?? null,
            people: o.event?.people ?? null,
            words: o.words,
            coffee_cents: o.coffee,
            tax_bps: o.taxBps,
            tax_cents: o.tax,
            tax_filed_by: o.taxFiledBy,
            fee_bps: o.feeBps,
            placed_by: o.placedBy,
            placed_at: o.placedAt,
            created_at: o.createdAt,
          })
          .returning(["id", "number"])
          .executeTakeFirstOrThrow();
        await writeLines(row.id, o.lines);
        return row;
      }),
    saveOrder: (id, o) =>
      asSystem(trx, async () => {
        const set = only({
          status: o.status,
          roast_id: o.roastId,
          roast_on: o.roastOn,
          open_until: o.openUntil,
          goes_out_on: o.goesOutOn,
          gets_there: o.getsThere,
          ship_to: o.shipTo && JSON.stringify(o.shipTo),
          coffee_cents: o.coffee,
          tax_bps: o.taxBps,
          tax_cents: o.tax,
          fee_bps: o.feeBps,
          fee_cents: o.fee,
          placed_at: o.placedAt,
          told_at: o.toldAt,
          asked_out_at: o.askedOutAt,
          out_at: o.outAt,
          tracking: o.tracking,
          bill_id: o.billId,
          ended_at: o.ended === undefined ? undefined : (o.ended?.at ?? null),
          ended_by: o.ended === undefined ? undefined : (o.ended?.by ?? null),
          because: o.ended === undefined ? undefined : (o.ended?.because ?? null),
          taken_out: o.takenOut && JSON.stringify(o.takenOut.map(takenOutRow)),
        });
        if (!changesNothing(set))
          await trx.updateTable("wholesale_order").set(set).where("id", "=", id).execute();
        if (o.lines) {
          await trx.deleteFrom("wholesale_order_line").where("order_id", "=", id).execute();
          await writeLines(id, o.lines);
        }
      }),

    // ---- regular orders ---------------------------------------------------------------------------

    regular: (id) =>
      asSystem(trx, async () => {
        const row = await hold(() =>
          trx.selectFrom("wholesale_regular").selectAll().where("id", "=", id).executeTakeFirst(),
        );
        return row ? ((await regularsFrom([row]))[0] ?? null) : null;
      }),
    regulars: (of) =>
      asSystem(trx, async () => {
        let query = trx.selectFrom("wholesale_regular").selectAll().where("status", "!=", "stopped");
        query =
          "shopId" in of
            ? query.where("roastery_id", "=", of.shopId)
            : query.where("company_id", "=", of.companyId);
        return regularsFrom(await query.orderBy("created_at").execute());
      }),
    addRegular: (r, at) =>
      asSystem(trx, async () => {
        const { id } = await trx
          .insertInto("wholesale_regular")
          .values({
            account_id: r.accountId,
            roastery_id: r.shopId,
            company_id: r.companyId,
            every_weeks: r.everyWeeks,
            anchor_on: r.anchor,
            created_at: at,
          })
          .returning("id")
          .executeTakeFirstOrThrow();
        await trx
          .insertInto("wholesale_regular_line")
          .values(r.lines.map((l) => ({ regular_id: id, coffee_id: l.rowId, bags: l.bags })))
          .execute();
        return id;
      }),
    saveRegular: (id, r) =>
      asSystem(trx, async () => {
        const set = only({
          every_weeks: r.everyWeeks,
          anchor_on: r.anchor,
          status: r.status,
          paused_until: r.pausedUntil,
          stopped_at: r.stoppedAt,
        });
        if (!changesNothing(set))
          await trx.updateTable("wholesale_regular").set(set).where("id", "=", id).execute();
        if (r.lines) {
          await trx.deleteFrom("wholesale_regular_line").where("regular_id", "=", id).execute();
          await trx
            .insertInto("wholesale_regular_line")
            .values(r.lines.map((l) => ({ regular_id: id, coffee_id: l.rowId, bags: l.bags })))
            .execute();
        }
      }),
    turns: (regularId) =>
      asSystem(trx, async () => {
        const rows = await trx
          .selectFrom("wholesale_order")
          .selectAll()
          .where("regular_id", "=", regularId)
          .orderBy("planned_on", "desc")
          .limit(60)
          .execute();
        // One that nobody has said a word about is over like one that went out.
        const isOver = (r: (typeof rows)[number]) =>
          r.status === "out" || (r.status === "placed" && r.asked_out_at !== null);
        const open = rows.find((r) => r.status === "placed" && !isOver(r));
        const last = rows.find(isOver);
        return {
          open: open ? ((await withLines([open]))[0] ?? null) : null,
          last: last?.planned_on ? { plannedOn: last.planned_on, roastOn: last.roast_on } : null,
          known: rows.flatMap((r) => (r.planned_on ? [r.planned_on] : [])),
        };
      }),
    dropTurn: (orderId) =>
      asSystem(trx, async () => {
        await trx
          .deleteFrom("wholesale_order")
          .where("id", "=", orderId)
          .where("status", "=", "placed")
          .where("regular_id", "is not", null)
          .execute();
      }),

    // ---- bills ------------------------------------------------------------------------------------

    bill: (ref) =>
      asSystem(trx, async () => {
        const all = trx.selectFrom("wholesale_bill").selectAll();
        const query =
          "id" in ref
            ? all.where("id", "=", ref.id)
            : "number" in ref
              ? all.where("number", "=", ref.number)
              : all.where("payment_id", "=", ref.paymentId);
        const row = await hold(() => query.executeTakeFirst());
        return row ? billFrom(row) : null;
      }),
    collecting: (o) =>
      asSystem(trx, async () => {
        // Two deliveries of one minute go on one bill.
        await sql`select pg_advisory_xact_lock(hashtextextended(${`bill ${o.companyId}`}, 0))`.execute(trx);
        const known = await trx
          .selectFrom("wholesale_bill")
          .select("id")
          .where("company_id", "=", o.companyId)
          .where("month", "=", o.month)
          .where("status", "=", "open")
          .where(sql<boolean>`roastery_id is not distinct from ${o.shopId}::uuid`)
          .executeTakeFirst();
        if (known) return known.id;
        const row = await trx
          .insertInto("wholesale_bill")
          .values({
            company_id: o.companyId,
            roastery_id: o.shopId,
            month: o.month,
            status: "open",
            due_on: o.dueOn,
            created_at: o.at,
          })
          .returning("id")
          .executeTakeFirstOrThrow();
        return row.id;
      }),
    addBill: (o) =>
      asSystem(trx, async () => {
        const row = await trx
          .insertInto("wholesale_bill")
          .values({
            company_id: o.companyId,
            roastery_id: o.shopId,
            status: "due",
            issued_on: o.issuedOn,
            due_on: o.dueOn,
            created_at: o.at,
          })
          .returning("id")
          .executeTakeFirstOrThrow();
        return row.id;
      }),
    saveBill: (id, b) =>
      asSystem(trx, async () => {
        const set = only({
          status: b.status,
          issued_on: b.issuedOn,
          due_on: b.dueOn,
          payment_id: b.paymentId,
          payment_try: b.paymentTry,
          paying_since: b.payingSince,
          on_its_way_at: b.onItsWayAt,
          paid_at: b.paidAt,
          paid_with: b.paidWith,
          reminded_at: b.remindedAt,
          reminders: b.reminders,
        });
        if (!changesNothing(set))
          await trx.updateTable("wholesale_bill").set(set).where("id", "=", id).execute();
      }),
    dropBill: (id) =>
      asSystem(trx, async () => {
        await trx.deleteFrom("wholesale_bill").where("id", "=", id).execute();
      }),
    halfPaid: (before) =>
      asSystem(trx, () =>
        trx
          .selectFrom("wholesale_bill")
          .select(["id", "payment_id as paymentId"])
          .where("status", "=", "due")
          .where("paying_since", "<", before)
          .orderBy("paying_since")
          .execute(),
      ),
    bills: (o) =>
      asSystem(trx, async () => {
        let query = trx.selectFrom("wholesale_bill as b").selectAll("b");
        if (o.companyId) query = query.where("b.company_id", "=", o.companyId);
        if (o.shopId) {
          const shop = o.shopId;
          query = query.where((e) =>
            e.or([
              e("b.roastery_id", "=", shop),
              e.exists(
                e
                  .selectFrom("wholesale_order as x")
                  .select("x.id")
                  .whereRef("x.bill_id", "=", "b.id")
                  .where("x.roastery_id", "=", shop),
              ),
            ]),
          );
        }
        if (o.statuses) query = query.where("b.status", "in", [...o.statuses]);
        query = query.orderBy("b.due_on", "desc").orderBy("b.created_at", "desc");
        if (o.last) query = query.limit(o.last);
        return (await query.execute()).map(billFrom);
      }),
    parts: (billIds) =>
      asSystem(trx, async () => {
        if (billIds.length === 0) return [];
        const rows = await trx
          .selectFrom("wholesale_bill_part")
          .selectAll()
          .where("bill_id", "in", [...billIds])
          .orderBy("roastery_id")
          .execute();
        return rows.map((r) => ({
          billId: r.bill_id,
          shopId: r.roastery_id,
          coffee: cents(r.coffee_cents),
          tax: cents(r.tax_cents),
          fee: cents(r.fee_cents),
          cardFee: cents(r.card_fee_cents),
        }));
      }),
    saveParts: (billId, parts: readonly BillPart[]) =>
      asSystem(trx, async () => {
        await trx.deleteFrom("wholesale_bill_part").where("bill_id", "=", billId).execute();
        if (parts.length === 0) return;
        await trx
          .insertInto("wholesale_bill_part")
          .values(
            parts.map((p) => ({
              bill_id: billId,
              roastery_id: p.shopId,
              coffee_cents: p.coffee,
              tax_cents: p.tax,
              fee_cents: p.fee,
              card_fee_cents: p.cardFee,
            })),
          )
          .execute();
      }),

    credits: (o) =>
      asSystem(trx, async () => {
        if (o.billIds?.length === 0 || o.waitsFor?.shopIds.length === 0) return [];
        let query = trx
          .selectFrom("wholesale_credit as k")
          .innerJoin("wholesale_order as o", "o.id", "k.order_id")
          .selectAll("k")
          .select("o.number");
        if (o.billIds) query = query.where("k.bill_id", "in", [...o.billIds]);
        if (o.orderId) query = query.where("k.order_id", "=", o.orderId);
        if (o.waitsFor)
          query = query
            .where("k.bill_id", "is", null)
            .where("k.company_id", "=", o.waitsFor.companyId)
            .where("k.roastery_id", "in", [...o.waitsFor.shopIds]);
        const rows = await query.orderBy("k.given_at").execute();
        return rows.map(
          (k): WholesaleCredit => ({
            id: k.id,
            orderId: k.order_id,
            number: k.number,
            shopId: k.roastery_id,
            companyId: k.company_id,
            coffee: cents(k.coffee_cents),
            tax: cents(k.tax_cents),
            fee: cents(k.fee_cents),
            because: k.because,
            billId: k.bill_id,
            givenAt: k.given_at,
          }),
        );
      }),
    addCredit: (c) =>
      asSystem(trx, async () => {
        await trx
          .insertInto("wholesale_credit")
          .values({
            order_id: c.orderId,
            roastery_id: c.shopId,
            company_id: c.companyId,
            coffee_cents: c.coffee,
            tax_cents: c.tax,
            fee_cents: c.fee,
            because: c.because,
            bill_id: c.billId,
            given_by: c.givenBy,
            given_at: c.givenAt,
          })
          .execute();
      }),
    putCredits: (ids, billId) =>
      asSystem(trx, async () => {
        if (ids.length === 0) return;
        await trx
          .updateTable("wholesale_credit")
          .set({ bill_id: billId })
          .where("id", "in", [...ids])
          .execute();
      }),
    freeCredits: (billId) =>
      asSystem(trx, async () => {
        await trx
          .updateTable("wholesale_credit")
          .set({ bill_id: null })
          .where("bill_id", "=", billId)
          .execute();
      }),

    due: (at) =>
      asSystem(trx, async () => {
        const ids = async (query: ReturnType<typeof sql<{ id: string }>>) =>
          (await query.execute(trx)).rows.map((r) => r.id);
        const today = localTime(at, OUR_TIME_ZONE).day;
        return {
          regulars: await ids(sql`
            select r.id from wholesale_regular r
            where (r.status = 'active' and not exists (
                     select 1 from wholesale_order o
                     where o.regular_id = r.id and o.status = 'placed' and o.asked_out_at is null))
               or (r.status = 'paused' and r.paused_until <= ${addDays(today, 4)}::date)
            order by r.created_at`),
          roastChanged: await ids(sql`
            select o.id from wholesale_order o join roastery s on s.id = o.roastery_id
            left join roast r on r.id = o.roast_id
            where o.status in ('asked', 'placed')
              and (r.id is null or r.status = 'cancelled' or r.roast_on is distinct from o.roast_on
                   or r.cutoff_at is distinct from o.open_until
                   -- The door is closed on that day, or open after all.
                   or (o.gets_there = 'pickup'
                       and (r.pickup_from at time zone s.timezone)::date is distinct from o.goes_out_on))
            order by o.created_at`),
          unanswered: await ids(sql`
            select o.id from wholesale_order o where o.status = 'asked' and o.open_until <= ${at} order by o.created_at`),
          toTell: await ids(sql`
            select o.id from wholesale_order o
            where o.status = 'placed' and o.kind = 'regular' and o.told_at is null
              and o.open_until > ${at} and o.open_until <= ${new Date(at.getTime() + 40 * 3_600_000)}
            order by o.open_until`),
          forgotten: (
            await sql<{ shopId: string; orderIds: string[] }>`
              select o.roastery_id as "shopId", array_agg(o.id::text order by o.goes_out_on, o.created_at) as "orderIds"
              from wholesale_order o join roastery r on r.id = o.roastery_id
              where o.status = 'placed' and o.asked_out_at is null
                and o.goes_out_on < (${at}::timestamptz at time zone r.timezone)::date
                and (${at}::timestamptz at time zone r.timezone)::time >= '10:00'
              group by o.roastery_id`.execute(trx)
          ).rows,
          certificates: (
            await sql<{ companyId: string; accountIds: string[] }>`
              select a.company_id as "companyId", array_agg(a.id::text order by a.opened_at) as "accountIds"
              from wholesale_account a
              join company c on c.id = a.company_id
              join roastery r on r.id = a.roastery_id
              cross join lateral (
                select (a.certificate_from + make_interval(months => ${CERTIFICATE_MONTHS}::int))::date as ends_on,
                       (${at}::timestamptz at time zone r.timezone)::date as today) d
              where a.status = 'open' and c.sells_it_on and a.told_end_of is distinct from a.certificate_from
                and d.today < d.ends_on and d.today >= d.ends_on - ${CERTIFICATE_WARNING_DAYS}::int
              group by a.company_id`.execute(trx)
          ).rows,
        };
      }),
  };
}
