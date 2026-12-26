import { milesBetween } from "../../directory/near";
import type { UnitOfWork } from "../../ports/unit-of-work";
import type { Clock } from "../../shared/clock";
import { type Cents, cents } from "../../shared/money";
import type { PlainDate } from "../../shared/plain-date";
import { NotFound, Refused } from "../../shared/refused";
import { SYSTEM } from "../../shared/who";
import { type Ways, wayTo } from "../../wholesale/on-its-way";
import type { Pays } from "../../wholesale/terms";
import type { MenuShop } from "../menu";
import type { Member } from "../orders/shop";
import type { Tx } from "../tx";
import type { CompanyAddress, CompanyKind, PriceRow, ShopOffer, WholesaleAccount } from "./book";
import { todayFor } from "./sheet";
import { closeAccount, declineAccount, openAccount, tellCompany, words } from "./steps";

// What a roaster decides about its businesses (Web 13.4, 13.5): how it supplies them, who gets an account, how each of them pays,
// and what five pounds cost.

/** Open accounts whose bags got there until now and would not any more. Their regular orders would end without a word. */
async function whoCannotGetIt(tx: Tx, shop: MenuShop, before: Ways, after: Ways): Promise<string[]> {
  const who: string[] = [];
  for (const account of await tx.wholesale.accounts({ shopId: shop.id })) {
    if (account.status !== "open") continue;
    const company = await tx.wholesale.company({ id: account.companyId });
    if (!company) continue;
    const miles = shop.at && company.at ? milesBetween(company.at, shop.at) : null;
    if (wayTo(before, miles) !== null && wayTo(after, miles) === null) who.push(company.name);
  }
  return who;
}

export interface AccountDeps {
  readonly unit: UnitOfWork<Tx>;
  readonly clock: Clock;
}
export interface OfferWish {
  readonly takesNew: boolean;
  readonly deliversMiles: number | null;
  readonly ships: boolean;
  readonly pickup: boolean;
  readonly samples: boolean;
  readonly howToPay: string | null;
}
export interface PayTerms {
  readonly pays: Pays;
  readonly payDays: number | null;
}
export interface CompanyTyped {
  readonly name: string;
  readonly kind: CompanyKind;
  readonly drinkers: number | null;
  readonly sellsItOn: boolean;
  readonly address: CompanyAddress;
  readonly deliverNote: string | null;
  readonly email: string;
  readonly phone: string | null;
  readonly grind: string;
}

/** Nobody needs more prices than that, and a list on one page has no more room. */
export const MOST_ROWS = 40;
/** A typed price above it is a slip. */
const HIGHEST_PRICE = cents(100_000);

const checkTerms = (t: PayTerms): PayTerms => {
  if (t.pays !== "delivery") return { pays: t.pays, payDays: null };
  if (t.payDays === null || t.payDays < 1 || t.payDays > 90)
    throw new Refused("invalid_request", { field: "payDays" });
  return t;
};
export const typedCompany = (c: CompanyTyped): CompanyTyped => {
  const name = c.name.trim().replace(/\s+/g, " ");
  if (name === "" || name.length > 100) throw new Refused("invalid_request", { field: "name" });
  return {
    ...c,
    name,
    email: c.email.trim().toLowerCase(),
    deliverNote: words(c.deliverNote, 300),
    drinkers: c.kind === "office" ? c.drinkers : null,
  };
};

export function makeWholesaleAccounts({ unit, clock }: AccountDeps) {
  const mine = async (tx: Tx, m: Member, id: string): Promise<WholesaleAccount> => {
    const account = await tx.wholesale.account({ id });
    if (account?.shopId !== m.shopId) throw new NotFound("account");
    return account;
  };
  const offerOf = async (tx: Tx, shopId: string): Promise<ShopOffer> => {
    const offer = await tx.wholesale.offer(shopId);
    if (!offer) throw new Refused("too_late", { why: "no_offer" });
    return offer;
  };
  const rowOf = async (tx: Tx, shopId: string, rowId: string): Promise<PriceRow> => {
    const row = (await tx.wholesale.rows([shopId])).find((r) => r.id === rowId);
    if (!row) throw new NotFound("coffee");
    return row;
  };
  const checkPrice = (price: Cents): Cents => {
    if (price < 100 || price > HIGHEST_PRICE) throw new Refused("invalid_request", { field: "price" });
    return price;
  };

  return {
    /**
     * How it supplies businesses. The first time it says yes to what we take of accounts that find it here, and the page shows these
     * numbers. `sawRates` are the ones on the page.
     */
    saveOffer: (m: Member, wish: OfferWish, sawRates: ShopOffer["rates"] | null): Promise<void> =>
      unit.run(SYSTEM, async (tx) => {
        const [shop] = await tx.shopping.shops([m.shopId]);
        if (!shop) throw new NotFound("roastery");
        if (wish.deliversMiles === null && !wish.ships && !wish.pickup)
          throw new Refused("invalid_request", { field: "ways" });
        const before = await tx.wholesale.offer(m.shopId);
        const { firstBps, laterBps, firstMonths } = await tx.wholesale.settings(shop.market.id);
        const now = { firstBps, laterBps, firstMonths };
        const saysYes =
          sawRates?.firstBps === firstBps &&
          sawRates.laterBps === laterBps &&
          sawRates.firstMonths === firstMonths;
        if (!before && !saysYes) throw new Refused("changed_meanwhile", { why: "rates" });
        if (before) {
          const who = await whoCannotGetIt(tx, shop, before, wish);
          if (who.length > 0)
            throw new Refused("invalid_request", { field: "ways", why: "somebody", who: who.join(", ") });
        }
        await tx.wholesale.saveOffer(
          {
            shopId: m.shopId,
            ...wish,
            howToPay: words(wish.howToPay, 500),
            rates: saysYes || !before ? now : before.rates,
          },
          m.userId,
          clock.now(),
          saysYes,
        );
      }),

    /** "Add an account": somebody who buys there already. It costs nothing, for good. */
    add: (
      m: Member,
      wish: CompanyTyped &
        PayTerms & { readonly certificateFrom: PlainDate | null; readonly note: string | null },
    ): Promise<string> =>
      unit.run(SYSTEM, async (tx) => {
        const now = clock.now();
        await offerOf(tx, m.shopId);
        const [shop] = await tx.shopping.shops([m.shopId]);
        if (!shop) throw new NotFound("roastery");
        const typed = typedCompany(wish);
        const terms = checkTerms(wish);
        if (terms.pays === "here" && !typed.email) throw new Refused("invalid_request", { field: "email" });
        const company = await tx.wholesale.addCompany(
          { ...typed, marketId: shop.market.id, at: await tx.wholesale.placeOf(typed.address.postalCode) },
          now,
        );
        const id = await tx.wholesale.addAccount({
          shopId: m.shopId,
          companyId: company.id,
          status: "asked",
          broughtBy: "roastery",
          ...terms,
          rates: { firstBps: 0, laterBps: 0, firstUntil: null },
          certificateFrom: typed.sellsItOn ? wish.certificateFrom : null,
          certificateKey: null,
          note: words(wish.note),
          askedWords: null,
          askedAt: now,
          openedAt: null,
        });
        const account = await mine(tx, m, id);
        await openAccount(tx, account, terms, now);
        const inviteId = await tx.wholesale.invite({
          companyId: company.id,
          email: typed.email,
          fromShop: m.shopId,
          invitedBy: m.userId,
          at: now,
        });
        await tellCompany(tx, "business_invite", { inviteId });
        return id;
      }),

    /** "Approve", or no with a reason. */
    answer: (
      m: Member,
      id: string,
      o: { readonly yes: PayTerms } | { readonly no: string | null },
    ): Promise<void> =>
      unit.run(SYSTEM, async (tx) => {
        const now = clock.now();
        const account = await mine(tx, m, id);
        if (account.status !== "asked") throw new Refused("too_late", { why: account.status });
        if ("yes" in o) {
          await openAccount(tx, account, checkTerms(o.yes), now);
          await tellCompany(tx, "business_account", { accountId: id });
          return;
        }
        await declineAccount(tx, account, words(o.no, 500), now);
      }),

    /** How they pay from the next bill on, the certificate they hold, and a note that only the shop reads. */
    change: (
      m: Member,
      id: string,
      o: PayTerms & { readonly certificateFrom: PlainDate | null; readonly note: string | null },
    ): Promise<void> =>
      unit.run(SYSTEM, async (tx) => {
        const account = await mine(tx, m, id);
        const terms = checkTerms(o);
        if (account.broughtBy === "hereabouts" && terms.pays !== "here")
          throw new Refused("invalid_request", { field: "pays" });
        const company = await tx.wholesale.company({ id: account.companyId });
        if (!company) throw new NotFound("company");
        const today = await todayFor(tx, company, clock.now());
        if (o.certificateFrom && o.certificateFrom > today)
          throw new Refused("invalid_request", { field: "certificateFrom" });
        const isNew = o.certificateFrom !== account.certificateFrom;
        await tx.wholesale.saveAccount(id, {
          ...terms,
          certificateFrom: o.certificateFrom,
          certificateKey: isNew ? (company.certificate?.key ?? null) : account.certificateKey,
          note: words(o.note),
        });
      }),

    /** No new orders, and nothing regular any more. What is placed still goes out, and what is owed is still owed. */
    close: (m: Member, id: string): Promise<void> =>
      unit.run(SYSTEM, async (tx) => {
        const account = await mine(tx, m, id);
        if (account.status !== "open") throw new Refused("too_late", { why: account.status });
        await closeAccount(tx, account, clock.now());
      }),
    openAgain: (m: Member, id: string): Promise<void> =>
      unit.run(SYSTEM, async (tx) => {
        const account = await mine(tx, m, id);
        if (account.status === "open") return;
        await openAccount(tx, account, account, clock.now());
        await tellCompany(tx, "business_account", { accountId: id });
      }),

    // ---- the price list (Web 13.5) ----------------------------------------------------------------

    /** A coffee of the shop, or a blend that only one account gets. */
    addCoffee: (
      m: Member,
      o:
        | { readonly productId: string; readonly price: Cents }
        | { readonly name: string; readonly accountId: string; readonly price: Cents },
    ): Promise<string> =>
      unit.run(SYSTEM, async (tx) => {
        const now = clock.now();
        await offerOf(tx, m.shopId);
        const price = checkPrice(o.price);
        const rows = await tx.wholesale.rows([m.shopId]);
        if (rows.length >= MOST_ROWS) throw new Refused("too_often", { why: "rows" });
        if ("productId" in o) {
          const coffee = (await tx.wholesale.menu([m.shopId])).find((c) => c.id === o.productId);
          if (coffee?.kind !== "coffee") throw new NotFound("coffee");
          if (rows.some((r) => r.productId === o.productId)) throw new Refused("changed_meanwhile");
          return tx.wholesale.addRow(
            { shopId: m.shopId, productId: o.productId, name: coffee.name, price, onlyFor: null },
            now,
          );
        }
        const account = await mine(tx, m, o.accountId);
        const name = words(o.name, 100);
        if (!name) throw new Refused("invalid_request", { field: "name" });
        const rowId = await tx.wholesale.addRow(
          { shopId: m.shopId, productId: null, name, price: null, onlyFor: account.id },
          now,
        );
        await tx.wholesale.setOwnPrice({ shopId: m.shopId, accountId: account.id, rowId, price });
        return rowId;
      }),

    /** List prices and own prices, all at once. An own price of null is the list price again. */
    savePrices: (
      m: Member,
      prices: readonly {
        readonly rowId: string;
        readonly accountId: string | null;
        readonly price: Cents | null;
      }[],
    ): Promise<void> =>
      unit.run(SYSTEM, async (tx) => {
        for (const p of prices) {
          const row = await rowOf(tx, m.shopId, p.rowId);
          const price = p.price === null ? null : checkPrice(p.price);
          if (p.accountId === null) {
            if (price === null || row.onlyFor !== null)
              throw new Refused("invalid_request", { field: "price" });
            await tx.wholesale.saveRow(row.id, { price });
            continue;
          }
          const account = await mine(tx, m, p.accountId);
          if (row.onlyFor !== null && (row.onlyFor !== account.id || price === null))
            throw new Refused("invalid_request", { field: "price" });
          await tx.wholesale.setOwnPrice({
            shopId: m.shopId,
            accountId: account.id,
            rowId: row.id,
            // The same as the list price is no price of its own: it goes along when the list changes.
            price: price === row.price ? null : price,
          });
        }
      }),

    /** Off the list. Orders that are placed keep it, and regular ones go on without it. */
    removeCoffee: (m: Member, rowId: string): Promise<void> =>
      unit.run(SYSTEM, async (tx) => {
        await rowOf(tx, m.shopId, rowId);
        await tx.wholesale.removeRow(rowId, clock.now());
      }),
  };
}
export type WholesaleAccounts = ReturnType<typeof makeWholesaleAccounts>;
