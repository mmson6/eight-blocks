import { cents, type Place, type WholesaleAccount, type WholesaleBook } from "@eightblocks/core";
import type { Selectable } from "kysely";
import type { Scoped } from "../actor";
import { changesNothing } from "../changes";
import { loadMenu } from "../menu";
import { asSystem } from "../roles";
import type { WholesaleAccountTable } from "../schema";
import { billRows } from "./wholesale-bills";
import { companyRows } from "./wholesale-companies";
import { offerRows } from "./wholesale-offers";
import { businessOrderRows } from "./wholesale-orders";
import { only, wholesaleRows } from "./wholesale-rows";

// Businesses that buy 5 lb bags (docs/WHOLESALE.md). Only the server writes and reads here, after it has asked who that is.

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

export function wholesaleStore(trx: Scoped, now: () => Date): WholesaleBook {
  const { hold } = wholesaleRows(trx);
  return {
    ...companyRows(trx),
    ...offerRows(trx),
    ...businessOrderRows(trx, now),
    ...billRows(trx, now),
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
  };
}
