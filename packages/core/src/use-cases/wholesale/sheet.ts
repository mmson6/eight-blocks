import { milesBetween } from "../../directory/near";
import { mailDayFrom } from "../../orders/arrival";
import type { OpenRoast } from "../../orders/bag";
import { orderTax } from "../../pricing/order-tax";
import { type TaxRate, taxRateOn } from "../../pricing/tax-rate";
import { localTime } from "../../shared/local-time";
import { type Cents, cents } from "../../shared/money";
import type { PlainDate } from "../../shared/plain-date";
import { NotFound, Refused } from "../../shared/refused";
import { BAG_GRAMS, MOST_BAGS } from "../../wholesale/bags";
import { daysLate, stopsOrders } from "../../wholesale/bill";
import { type GetsThere, goesOutOn, wayTo } from "../../wholesale/on-its-way";
import { paysNoTax, wholesaleRate } from "../../wholesale/terms";
import type { MenuCoffee, MenuShop } from "../menu";
import type { Tx } from "../tx";
import type {
  Company,
  CompanyAddress,
  OnTheList,
  PriceRow,
  ShopOffer,
  WholesaleAccount,
  WholesaleLine,
} from "./book";

// What a business can order from whom, on which day it leaves, and what it costs. The list of roasters, the order sheet, regular
// orders and what a roaster types itself all come through here.

/** One roaster as a business sees it. */
export interface Supplier {
  readonly shop: MenuShop;
  readonly offer: ShopOffer;
  /** Null: they have not asked it for anything yet. */
  readonly account: WholesaleAccount | null;
  readonly miles: number | null;
  /** Null: the coffee cannot get there. */
  readonly way: GetsThere | null;
  readonly list: readonly OnTheList[];
}

const SELLS: readonly MenuShop["status"][] = ["active", "paused"];
const gone = (c: MenuCoffee): boolean => c.status === "archived" || c.saleState !== "on_sale";

/** The coffees of one price list as one account sees them. A coffee that is sold out is not on it. */
export function listFor(
  shop: MenuShop,
  rows: readonly PriceRow[],
  menu: readonly MenuCoffee[],
  account: Pick<WholesaleAccount, "id"> | null,
  ownPrices: readonly { readonly accountId: string; readonly rowId: string; readonly price: Cents }[],
): OnTheList[] {
  const coffees = menu.filter((c) => c.shop.id === shop.id);
  // A blend that is only made for one account can be in every roast of the shop.
  const every = [...new Map(coffees.flatMap((c) => c.roasts).map((r) => [r.id, r])).values()].sort((a, b) =>
    a.roastOn < b.roastOn ? -1 : 1,
  );
  return rows
    .filter((r) => r.shopId === shop.id && (r.onlyFor === null || r.onlyFor === account?.id))
    .flatMap((r): OnTheList[] => {
      const coffee = r.productId === null ? null : coffees.find((c) => c.id === r.productId);
      if (coffee === undefined || (coffee && gone(coffee))) return [];
      const own = ownPrices.find((p) => p.accountId === account?.id && p.rowId === r.id)?.price;
      const price = own ?? r.price;
      if (price === null) return [];
      return [
        {
          rowId: r.id,
          productId: r.productId,
          name: coffee?.name ?? r.name,
          shop,
          isTheirs: r.onlyFor !== null,
          price,
          decaf: coffee?.decaf ?? false,
          forEverybody: coffee !== null && coffee.roastLevel === "medium" && !coffee.flavored,
          roasts: coffee ? coffee.roasts : every,
        },
      ];
    });
}

/**
 * Everybody a company can order from, or one of them. The ones it knows come first, then the closest. A shop on a break is not
 * among them, unless somebody asks for it.
 */
export async function suppliersOf(
  tx: Tx,
  company: Company,
  only?: string,
  o: { readonly alsoAway: boolean } = { alsoAway: false },
): Promise<Supplier[]> {
  const accounts = await tx.wholesale.accounts({ companyId: company.id });
  const known = new Map(accounts.map((a) => [a.shopId, a]));
  const offers: ShopOffer[] = [];
  if (only) {
    const offer = await tx.wholesale.offer(only);
    if (offer) offers.push(offer);
  } else {
    const all = await tx.wholesale.offers(company.marketId);
    offers.push(...all.filter((o) => o.takesNew || known.has(o.shopId)));
  }
  const theirs = offers.filter((o) => {
    const { status } = known.get(o.shopId) ?? { status: "asked" as const };
    return status !== "declined" && status !== "closed";
  });
  return readSuppliers(tx, company, theirs, known, o.alsoAway);
}

async function readSuppliers(
  tx: Tx,
  company: Company,
  offers: readonly ShopOffer[],
  known: ReadonlyMap<string, WholesaleAccount>,
  alsoAway: boolean,
): Promise<Supplier[]> {
  if (offers.length === 0) return [];
  const ids = offers.map((o) => o.shopId);
  const shops = (await tx.shopping.shops(ids)).filter(
    (s) => SELLS.includes(s.status) && (s.takesOrders || alsoAway),
  );
  const menu = await tx.wholesale.menu(ids);
  const rows = await tx.wholesale.rows(ids);
  const own = await tx.wholesale.ownPrices([...known.values()].map((a) => a.id));
  return shops
    .flatMap((shop): Supplier[] => {
      const offer = offers.find((o) => o.shopId === shop.id);
      if (!offer) return [];
      const account = known.get(shop.id) ?? null;
      const miles = shop.at && company.at ? milesBetween(company.at, shop.at) : null;
      return [
        {
          shop,
          offer,
          account,
          miles,
          way: wayTo(offer, miles),
          list: listFor(shop, rows, menu, account, own),
        },
      ];
    })
    .sort(
      (a, b) =>
        Number(b.account?.status === "open") - Number(a.account?.status === "open") ||
        (a.miles ?? 9999) - (b.miles ?? 9999) ||
        a.shop.name.localeCompare(b.shop.name),
    );
}

/** One order to be: one roaster, one roast. */
export interface PlannedOrder {
  readonly supplier: Supplier;
  readonly way: GetsThere;
  readonly roast: OpenRoast;
  readonly goesOutOn: PlainDate;
  readonly lines: readonly WholesaleLine[];
  readonly coffee: Cents;
  readonly taxBps: number;
  readonly tax: Cents;
  readonly feeBps: number;
}
/** What the sums of an order need besides the roaster. */
export interface OrderFacts {
  readonly company: Company;
  readonly taxRates: readonly TaxRate[];
  readonly now: Date;
}
export interface Wanted {
  readonly rowId: string;
  readonly bags: number;
}

export const lineOf = (c: OnTheList, bags: number, price: Cents = c.price): WholesaleLine => ({
  rowId: c.rowId,
  productId: c.productId,
  name: c.name,
  bags,
  grams: BAG_GRAMS,
  price,
});
export const sumOf = (lines: readonly Pick<WholesaleLine, "bags" | "price">[]): Cents =>
  cents(lines.reduce((n, l) => n + l.bags * l.price, 0));

/** The day in the shop when somebody can fetch it, and the day when boxes leave. */
export const daysOf = (
  roast: Pick<OpenRoast, "roastOn" | "boxesLeaveAt" | "pickupFrom">,
  timeZone: string,
) => ({
  roastOn: roast.roastOn,
  leavesOn: mailDayFrom(localTime(roast.boxesLeaveAt, timeZone).day),
  pickupOn: localTime(roast.pickupFrom, timeZone).day,
});

/** The first roasts that all of these coffees are in. */
export const roastsWithAll = (coffees: readonly OnTheList[]): readonly OpenRoast[] => {
  const [first, ...others] = coffees;
  return (first?.roasts ?? []).filter((r) => others.every((c) => c.roasts.some((x) => x.id === r.id)));
};

/**
 * Turns bags into orders. All coffees of a roaster go in one roast if there is one that has them all. If there is none, each
 * coffee takes its own next one, and that makes two orders of one roaster.
 */
export function planOrders(
  suppliers: readonly Supplier[],
  wanted: readonly Wanted[],
  o: OrderFacts,
): PlannedOrder[] {
  const planned: PlannedOrder[] = [];
  const bags = new Map<string, number>();
  for (const w of wanted) {
    if (!Number.isInteger(w.bags) || w.bags < 0 || w.bags > MOST_BAGS)
      throw new Refused("invalid_request", { field: "bags" });
    if (w.bags > 0) bags.set(w.rowId, w.bags);
  }
  for (const supplier of suppliers) {
    const mine = supplier.list.filter((c) => bags.has(c.rowId));
    if (mine.length === 0) continue;
    const { way, shop } = supplier;
    if (!way) throw new Refused("does_not_ship_there", { shop: shop.name });
    const groups = new Map<string, { roast: OpenRoast; coffees: OnTheList[] }>();
    const [together] = roastsWithAll(mine);
    for (const c of mine) {
      const roast = together ?? c.roasts[0];
      if (!roast) throw new Refused("roast_closed", { rowId: c.rowId, coffee: c.name });
      const group = groups.get(roast.id) ?? { roast, coffees: [] };
      group.coffees.push(c);
      groups.set(roast.id, group);
    }
    for (const { roast, coffees } of groups.values()) {
      planned.push(
        priced(
          supplier,
          way,
          roast,
          coffees.map((c) => lineOf(c, bags.get(c.rowId) ?? 0)),
          o,
        ),
      );
    }
  }
  const found = new Set(planned.flatMap((p) => p.lines.map((l) => l.rowId)));
  const missing = [...bags.keys()].find((id) => !found.has(id));
  if (missing) throw new Refused("sold_out", { rowId: missing });
  return planned;
}

export function priced(
  supplier: Supplier,
  way: GetsThere,
  roast: OpenRoast,
  lines: readonly WholesaleLine[],
  o: OrderFacts,
): PlannedOrder {
  const { shop, account, offer } = supplier;
  const today = localTime(o.now, shop.timeZone).day;
  const coffee = sumOf(lines);
  const rates = account?.rates ?? { ...offer.rates, firstUntil: null };
  return {
    supplier,
    way,
    roast,
    goesOutOn: goesOutOn(way, daysOf(roast, shop.timeZone)),
    lines,
    coffee,
    ...taxOn(coffee, { shop, company: o.company, account, taxRates: o.taxRates, today }),
    feeBps: wholesaleRate(account?.broughtBy ?? "eightblocks", rates, today),
  };
}

/** Whoever drinks the coffee pays the tax of the place where it is sold, as in the shop. */
export function taxOn(
  coffee: Cents,
  o: {
    readonly shop: MenuShop;
    readonly company: Pick<Company, "sellsItOn" | "address">;
    readonly account: Pick<WholesaleAccount, "certificateFrom"> | null;
    readonly taxRates: readonly TaxRate[];
    readonly today: PlainDate;
  },
): { readonly taxBps: number; readonly tax: Cents } {
  const certificateFrom = o.account?.certificateFrom ?? null;
  if (paysNoTax({ sellsItOn: o.company.sellsItOn, certificateFrom }, o.today))
    return { taxBps: 0, tax: cents(0) };
  const filedBy = o.shop.market.taxFiledBy;
  const place =
    filedBy === "roastery"
      ? { region: o.shop.region, town: o.shop.town ?? "" }
      : { region: o.company.address.region, town: o.company.address.city };
  const taxBps = taxRateOn(o.taxRates, place, "groceries", o.today) ?? 0;
  const tax = orderTax({
    coffee,
    paidByUs: cents(0),
    shipping: cents(0),
    pickupOffered: true,
    filedBy,
    rateBps: taxBps,
  });
  return { taxBps, tax };
}

export const regionsOf = (company: Company, suppliers: readonly Supplier[]): string[] => [
  ...new Set([company.address.region, ...suppliers.map((s) => s.shop.region)]),
];

export const shipToOf = (company: Company): CompanyAddress & { readonly recipient: string } => ({
  recipient: company.name,
  ...company.address,
});

/** The company behind a page, for one of its people. */
export async function companyOf(tx: Tx, userId: string, slug: string): Promise<Company> {
  const company = await tx.wholesale.company({ slug }, userId);
  if (!company) throw new NotFound("company");
  return company;
}

/** A bill of ours that has been late for two weeks: nothing new until it is paid. */
export async function unpaidBill(tx: Tx, companyId: string, now: Date): Promise<string | null> {
  const bills = await tx.wholesale.bills({ companyId, statuses: ["due"] });
  const company = await tx.wholesale.company({ id: companyId });
  if (!company || bills.length === 0) return null;
  const today = await todayFor(tx, company, now);
  return bills.find((b) => b.shopId === null && stopsOrders(daysLate(b, today)))?.number ?? null;
}

/** Days of a company are those of its city. */
export async function todayFor(tx: Tx, company: Pick<Company, "marketId">, now: Date): Promise<PlainDate> {
  return localTime(now, (await tx.wholesale.settings(company.marketId)).timeZone).day;
}
