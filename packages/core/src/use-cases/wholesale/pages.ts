import type { UnitOfWork } from "../../ports/unit-of-work";
import { certificateState, certificateUntil } from "../../shared/certificate";
import type { Clock } from "../../shared/clock";
import { localTime } from "../../shared/local-time";
import type { Cents } from "../../shared/money";
import { addDays, mondayOf, type PlainDate } from "../../shared/plain-date";
import { NotFound } from "../../shared/refused";
import { SYSTEM } from "../../shared/who";
import { BAG_LB } from "../../wholesale/bags";
import { byNeed, daysLate, mayRemindAgain } from "../../wholesale/bill";
import { goesOutOn } from "../../wholesale/on-its-way";
import { paysNoTax } from "../../wholesale/terms";
import type { MenuShop } from "../menu";
import type { Tx } from "../tx";
import { isRoasted, UNDO_OUT_MINUTES } from "./bills";
import type {
  BillPart,
  Company,
  WholesaleAccount,
  WholesaleBill,
  WholesaleCredit,
  WholesaleOrder,
  WholesaleRegular,
} from "./book";
import { billNow } from "./on-a-bill";
import { whichAreOver } from "./over";
import { companyOf, daysOf, planOrders, type Supplier, suppliersOf, unpaidBill, type Wanted } from "./sheet";
import { factsFor, hasNewerCertificate } from "./steps";
import { stoppedIn } from "./stopped";

// What stands on the pages of businesses and of the roasters who supply them (Web 13.4 to 13.14).

export interface WholesalePageDeps {
  readonly unit: UnitOfWork<Tx>;
  readonly clock: Clock;
}

export interface BillOnPage {
  readonly bill: WholesaleBill;
  readonly company: Company;
  /** Whose coffee is on it. */
  readonly shops: readonly MenuShop[];
  readonly parts: readonly BillPart[];
  readonly total: Cents;
  readonly late: number;
}
export interface BillWhole extends BillOnPage {
  readonly orders: readonly WholesaleOrder[];
  readonly credits: readonly WholesaleCredit[];
}
/** Whoever waits for an answer stands first. */
const ACCOUNT_PLACE = { asked: 0, open: 1, closed: 2, declined: 3 } as const;
/** Whoever has waited longest for an answer. */
const longestFirst = <T extends { readonly order: WholesaleOrder }>(asks: T[]): T[] =>
  asks.sort(
    (a, b) =>
      a.order.createdAt.getTime() - b.order.createdAt.getTime() ||
      a.order.number.localeCompare(b.order.number),
  );
/** Orders this long ago still stand under "On its way". */
const JUST_OUT_DAYS = 7;

export function makeWholesalePages({ unit, clock }: WholesalePageDeps) {
  const look = <T>(work: (tx: Tx, now: Date) => Promise<T>): Promise<T> =>
    unit.look(SYSTEM, (tx) => work(tx, clock.now()));
  const shopsOf = async (tx: Tx, ids: readonly string[]): Promise<Map<string, MenuShop>> =>
    new Map((await tx.shopping.shops([...new Set(ids)])).map((s) => [s.id, s]));
  const zoneOf = async (tx: Tx, company: Company): Promise<string> =>
    (await tx.wholesale.settings(company.marketId)).timeZone;

  /** `only`: the part of this roaster, and nothing about the others. */
  async function whole(tx: Tx, bill: WholesaleBill, now: Date, only?: string): Promise<BillWhole> {
    const company = await tx.wholesale.company({ id: bill.companyId });
    if (!company) throw new NotFound("company");
    const { orders, credits, parts } = await billNow(tx, bill);
    const paid = bill.status === "paid" ? await tx.wholesale.parts([bill.id]) : [];
    const mine = <R extends { readonly shopId: string }>(rows: readonly R[]): R[] =>
      rows.filter((r) => only === undefined || r.shopId === only);
    const shown = mine(paid.length > 0 ? paid : parts);
    const shops = await shopsOf(
      tx,
      shown.map((p) => p.shopId),
    );
    return {
      bill,
      company,
      orders: mine(orders),
      credits: mine(credits),
      parts: shown,
      shops: [...shops.values()].sort((a, b) => a.name.localeCompare(b.name)),
      total: shown.reduce((n, p) => (n + p.coffee + p.tax) as Cents, 0 as Cents),
      late: daysLate(bill, localTime(now, await zoneOf(tx, company)).day),
    };
  }
  const usual = (regulars: readonly WholesaleRegular[]) =>
    regulars.map((r) => ({
      pounds: r.lines.reduce((n, l) => n + l.bags * BAG_LB, 0),
      everyWeeks: r.everyWeeks,
    }));
  const certificateOf = (company: Company, account: WholesaleAccount, today: PlainDate) => ({
    from: account.certificateFrom,
    until: account.certificateFrom && certificateUntil(account.certificateFrom),
    counts: paysNoTax({ sellsItOn: company.sellsItOn, certificateFrom: account.certificateFrom }, today),
    state: certificateState(
      { from: account.certificateFrom, hasNewer: hasNewerCertificate(company, account) },
      today,
    ),
    /** They sent one that this roaster has not looked at. */
    isNew: hasNewerCertificate(company, account),
    key: company.certificate?.key ?? null,
  });

  return {
    // ---- the business -----------------------------------------------------------------------------

    /** What every page of a business needs, and "Business details". */
    company: (userId: string, slug: string) =>
      look(async (tx, now) => {
        const company = await companyOf(tx, userId, slug);
        const accounts = await tx.wholesale.accounts({ companyId: company.id });
        const shops = await shopsOf(
          tx,
          accounts.map((a) => a.shopId),
        );
        const today = localTime(now, await zoneOf(tx, company)).day;
        return {
          company,
          today,
          people: await tx.wholesale.people(company.id),
          invitations: await tx.wholesale.invitations(company.id),
          unpaid: await unpaidBill(tx, company.id, now),
          resaleForm: await tx.wholesale.resaleForm(company.address.region, today),
          accounts: accounts.flatMap((account) => {
            const shop = shops.get(account.shopId);
            return shop ? [{ account, shop, certificate: certificateOf(company, account, today) }] : [];
          }),
        };
      }),

    /** "Roasters who supply businesses" (Web 13.10). */
    roasters: (userId: string, slug: string) =>
      look(async (tx) => {
        const company = await companyOf(tx, userId, slug);
        const orders = await tx.wholesale.orders({ companyId: company.id });
        const suppliers = await suppliersOf(tx, company);
        return {
          company,
          suppliers: suppliers.map((s) => ({
            ...s,
            next: nextOf(s),
            hadSample: orders.some((o) => o.shopId === s.shop.id && o.kind === "sample"),
          })),
        };
      }),

    /** The order sheet (Web 13.11). */
    sheet: (userId: string, slug: string) =>
      look(async (tx, now) => {
        const company = await companyOf(tx, userId, slug);
        const orders = await tx.wholesale.orders({ companyId: company.id });
        const suppliers = (await suppliersOf(tx, company)).filter((s) => s.way !== null);
        const bought = orders.filter((o) => o.status !== "cancelled" && o.status !== "declined");
        const [last] = bought.filter((o) => o.kind === "order" || o.kind === "regular");
        // Everything that was ordered in the same moment is one order for whoever pressed the button.
        const together = bought.filter((o) => last && o.createdAt.getTime() === last.createdAt.getTime());
        const zone = await zoneOf(tx, company);
        const since = now.getTime() - JUST_OUT_DAYS * 86_400_000;
        const running = orders.filter(
          (o) =>
            o.status === "asked" ||
            (o.status === "placed" && o.roastId !== null) ||
            (o.status === "out" && (o.outAt?.getTime() ?? 0) > since),
        );
        return {
          company,
          today: localTime(now, zone).day,
          timeZone: zone,
          suppliers,
          usual: new Set(
            bought.filter((o) => o.kind !== "sample").flatMap((o) => o.lines.map((l) => l.rowId)),
          ),
          last: together.flatMap((o) => o.lines.map((l): Wanted => ({ rowId: l.rowId, bags: l.bags }))),
          running: await withShops(tx, running),
          unpaid: await unpaidBill(tx, company.id, now),
        };
      }),
    /** What these bags cost, and when they leave. */
    price: (userId: string, slug: string, lines: readonly Wanted[]) =>
      look(async (tx, now) => {
        const company = await companyOf(tx, userId, slug);
        const suppliers = await suppliersOf(tx, company);
        return planOrders(suppliers, lines, await factsFor(tx, company, suppliers, now));
      }),
    order: (userId: string, slug: string, number: string) =>
      look(async (tx, now) => {
        const company = await companyOf(tx, userId, slug);
        const order = await tx.wholesale.order({ number });
        if (order?.companyId !== company.id) throw new NotFound("order");
        const bill = order.billId ? await tx.wholesale.bill({ id: order.billId }) : null;
        const [seen] = await withShops(tx, [order]);
        if (!seen) throw new NotFound("order");
        const [supplier] = await suppliersOf(tx, company, order.shopId);
        const isOpen = order.openUntil === null || now < order.openUntil;
        return {
          ...seen,
          bill: bill?.number ?? null,
          credits: await tx.wholesale.credits({ orderId: order.id }),
          stopped: (await stoppedIn(tx, order)).filter((s) => s.stop.toldAt !== null),
          mayCancel:
            (order.status === "asked" && (order.kind === "event" || isOpen)) ||
            (order.status === "placed" && isOpen),
          mayChange:
            isOpen &&
            (order.status === "asked" || order.status === "placed") &&
            order.kind !== "event" &&
            order.kind !== "sample",
          list: supplier?.list.filter((c) => c.roasts.some((r) => r.id === order.roastId)) ?? [],
        };
      }),

    /** Regular orders (Web 13.12), and what a new one can have in it. */
    regulars: (userId: string, slug: string) =>
      look(async (tx, now) => {
        const company = await companyOf(tx, userId, slug);
        const zone = await zoneOf(tx, company);
        const suppliers = await suppliersOf(tx, company);
        const rows = await tx.wholesale.regulars({ companyId: company.id });
        const shops = await shopsOf(
          tx,
          rows.map((r) => r.shopId),
        );
        const all = [];
        for (const regular of rows) {
          const shop = shops.get(regular.shopId);
          const { open, last } = await tx.wholesale.turns(regular.id);
          const over = await whichAreOver(
            tx,
            regular.shopId,
            regular.lines.map((l) => l.rowId),
          );
          const there = suppliers.find((s) => s.shop.id === regular.shopId)?.list ?? [];
          if (shop)
            all.push({
              regular,
              /** What comes back by itself, and what does not. Everything else can be ordered now. */
              soldOut: regular.lines
                .map((l) => l.rowId)
                .filter((id) => !over.includes(id) && !there.some((c) => c.rowId === id)),
              over,
              /** It has given notice, and sells here until this day. */
              sellsUntil: await tx.notices.lastOrderOn(regular.shopId),
              shop,
              next: open,
              mayChangeNext: open !== null && (open.openUntil === null || now < open.openUntil),
              last: last?.roastOn ?? null,
            });
        }
        return {
          company,
          today: localTime(now, zone).day,
          regulars: all,
          names: await namesOf(tx, rows),
          suppliers: suppliers.filter(
            (s) => s.account?.status === "open" && s.way !== null && s.list.length > 0,
          ),
          unpaid: await unpaidBill(tx, company.id, now),
        };
      }),

    /** Everything that was billed (Web 13.14), the last one first. */
    invoices: (userId: string, slug: string) =>
      look(async (tx, now) => {
        const company = await companyOf(tx, userId, slug);
        const bills = await tx.wholesale.bills({ companyId: company.id, last: 60 });
        const shown: BillWhole[] = [];
        for (const b of bills) if (b.status !== "void") shown.push(await whole(tx, b, now));
        const settings = await tx.wholesale.settings(company.marketId);
        const first = byNeed(localTime(now, settings.timeZone).day);
        return { company, bills: shown.sort((a, b) => first(a.bill, b.bill)), bank: settings.bank };
      }),
    invoice: (userId: string, slug: string, number: string) =>
      look(async (tx, now) => {
        const company = await companyOf(tx, userId, slug);
        const bill = await tx.wholesale.bill({ number });
        if (bill?.companyId !== company.id) throw new NotFound("invoice");
        const offer = bill.shopId ? await tx.wholesale.offer(bill.shopId) : null;
        const { currency, bank } = await tx.wholesale.settings(company.marketId);
        return { ...(await whole(tx, bill, now)), howToPay: offer?.howToPay ?? null, currency, bank };
      }),

    // ---- the roaster ------------------------------------------------------------------------------

    /** Accounts (Web 13.4). */
    accounts: (shopId: string) =>
      look(async (tx, now) => {
        const [shop] = await tx.shopping.shops([shopId]);
        if (!shop) throw new NotFound("roastery");
        const { firstBps, laterBps, firstMonths } = await tx.wholesale.settings(shop.market.id);
        const accounts = await tx.wholesale.accounts({ shopId });
        const regulars = await tx.wholesale.regulars({ shopId });
        const open = await tx.wholesale.bills({ shopId, statuses: ["open", "due", "on_its_way"] });
        const owed = new Map<string, number>();
        for (const b of open) {
          const { total } = await whole(tx, b, now, shopId);
          owed.set(b.companyId, (owed.get(b.companyId) ?? 0) + total);
        }
        const today = localTime(now, shop.timeZone).day;
        const all = [];
        for (const account of accounts) {
          const company = await tx.wholesale.company({ id: account.companyId });
          if (!company) continue;
          all.push({
            account,
            company,
            usual: usual(regulars.filter((r) => r.accountId === account.id && r.status === "active")),
            owes: (owed.get(company.id) ?? 0) as Cents,
            certificate: certificateOf(company, account, today),
          });
        }
        return {
          shop,
          today,
          offer: await tx.wholesale.offer(shopId),
          ratesNow: { firstBps, laterBps, firstMonths },
          accounts: all.sort(
            (a, b) =>
              ACCOUNT_PLACE[a.account.status] - ACCOUNT_PLACE[b.account.status] ||
              a.company.name.localeCompare(b.company.name),
          ),
          asks: longestFirst(
            await withCompanies(tx, await tx.wholesale.orders({ shopId, statuses: ["asked"] })),
          ),
        };
      }),
    account: (shopId: string, id: string) =>
      look(async (tx, now) => {
        const account = await tx.wholesale.account({ id });
        const company = account && (await tx.wholesale.company({ id: account.companyId }));
        const [shop] = await tx.shopping.shops([shopId]);
        if (account?.shopId !== shopId || !company || !shop) throw new NotFound("account");
        const today = localTime(now, shop.timeZone).day;
        const [supplier] = await suppliersOf(tx, company, shopId);
        const regulars = (await tx.wholesale.regulars({ shopId })).filter((r) => r.accountId === id);
        const bills = (await tx.wholesale.bills({ shopId, last: 200 })).filter(
          (b) => b.companyId === company.id && b.status !== "void",
        );
        const shown: BillWhole[] = [];
        for (const b of bills.slice(0, 12)) shown.push(await whole(tx, b, now, shopId));
        return {
          shop,
          today,
          account,
          company,
          joined: (await tx.wholesale.people(company.id)).length > 0,
          usual: usual(regulars.filter((r) => r.status === "active")),
          regulars,
          names: await namesOf(tx, regulars),
          orders: await tx.wholesale.orders({ accountId: id, last: 20 }),
          bills: shown,
          list: supplier?.list ?? [],
          way: supplier?.way ?? null,
          miles: supplier?.miles ?? null,
          certificate: certificateOf(company, account, today),
        };
      }),
    /** The price list, and what can still go on it (Web 13.5). */
    prices: (shopId: string) =>
      look(async (tx, now) => {
        const [shop] = await tx.shopping.shops([shopId]);
        if (!shop) throw new NotFound("roastery");
        const rows = await tx.wholesale.rows([shopId]);
        const accounts = (await tx.wholesale.accounts({ shopId })).filter((a) => a.status === "open");
        const names = new Map<string, string>();
        for (const a of accounts)
          names.set(a.id, (await tx.wholesale.company({ id: a.companyId }))?.name ?? "");
        const menu = await tx.wholesale.menu([shopId]);
        const named = rows.map((r) => ({
          ...r,
          name: menu.find((c) => c.id === r.productId)?.name ?? r.name,
        }));
        return {
          shop,
          today: localTime(now, shop.timeZone).day,
          offer: await tx.wholesale.offer(shopId),
          rows: named.map((r) => {
            const coffee = menu.find((c) => c.id === r.productId);
            return {
              ...r,
              isGone: coffee ? coffee.status === "archived" || coffee.saleState !== "on_sale" : false,
              notes: coffee?.notes ?? [],
              roastLevel: coffee?.roastLevel ?? null,
              decaf: coffee?.decaf ?? false,
            };
          }),
          accounts: accounts.map((a) => ({ id: a.id, name: names.get(a.id) ?? "" })),
          own: await tx.wholesale.ownPrices(accounts.map((a) => a.id)),
          more: menu
            .filter(
              (c) =>
                c.kind === "coffee" && c.status !== "archived" && !rows.some((r) => r.productId === c.id),
            )
            .map((c) => ({ id: c.id, name: c.name })),
        };
      }),
    /** Everything for businesses in the roasts of one week (Web 13.6). */
    week: (shopId: string, from: PlainDate | null) =>
      look(async (tx, now) => {
        const [shop] = await tx.shopping.shops([shopId]);
        if (!shop) throw new NotFound("roastery");
        const today = localTime(now, shop.timeZone).day;
        const orders = await tx.wholesale.orders({ shopId, statuses: ["asked", "placed", "out"] });
        const placed = orders.filter((o) => o.status !== "asked" && o.kind !== "sample" && o.roastOn);
        // Without a wish it is the week of the next roast that has something in it.
        const next = placed
          .filter((o) => o.status === "placed" && o.roastOn && o.roastOn >= today)
          .map((o) => o.roastOn as PlainDate)
          .sort()[0];
        const monday = mondayOf(from ?? next ?? today);
        const until = addDays(monday, 6);
        const inWeek = orders.filter(
          (o) => o.status !== "asked" && o.roastOn !== null && o.roastOn >= monday && o.roastOn <= until,
        );
        return {
          shop,
          today,
          monday,
          orders: (await withCompanies(tx, inWeek)).sort(
            (a, b) =>
              (a.order.roastOn ?? "").localeCompare(b.order.roastOn ?? "") ||
              a.company.name.localeCompare(b.company.name),
          ),
          asks: longestFirst(
            await withCompanies(
              tx,
              orders.filter((o) => o.status === "asked"),
            ),
          ),
        };
      }),
    orderOf: (shopId: string, number: string) =>
      look(async (tx, now) => {
        const order = await tx.wholesale.order({ number });
        const [shop] = await tx.shopping.shops([shopId]);
        if (order?.shopId !== shopId || !shop) throw new NotFound("order");
        const [seen] = await withCompanies(tx, [order]);
        const account = await tx.wholesale.account({ id: order.accountId });
        if (!seen || !account) throw new NotFound("order");
        const bill = order.billId ? await tx.wholesale.bill({ id: order.billId }) : null;
        const [supplier] = await suppliersOf(tx, seen.company, shopId);
        const today = localTime(now, shop.timeZone).day;
        const undoUntil = order.outAt && new Date(order.outAt.getTime() + UNDO_OUT_MINUTES * 60_000);
        const stopped = await stoppedIn(tx, order);
        return {
          ...seen,
          shop,
          today,
          account,
          bill,
          credits: await tx.wholesale.credits({ orderId: order.id }),
          stopped,
          mayGoOut: order.status === "placed" && isRoasted(order, today) && stopped.length === 0,
          undoUntil: undoUntil && undoUntil > now ? undoUntil : null,
          list: supplier?.list ?? [],
        };
      }),
    /** The bills of a roaster, and its part of ours (Web 13.7). */
    billsOf: (shopId: string) =>
      look(async (tx, now) => {
        const [shop] = await tx.shopping.shops([shopId]);
        if (!shop) throw new NotFound("roastery");
        const today = localTime(now, shop.timeZone).day;
        const shown = [];
        for (const b of await tx.wholesale.bills({ shopId, last: 100 })) {
          if (b.status === "void") continue;
          const w = await whole(tx, b, now, shopId);
          const last = b.remindedAt && localTime(b.remindedAt, shop.timeZone).day;
          shown.push({ ...w, mayRemind: b.shopId === shopId && w.late > 0 && mayRemindAgain(last, today) });
        }
        const first = byNeed(today);
        return { shop, today, bills: shown.sort((a, b) => first(a.bill, b.bill)) };
      }),
    billOf: (shopId: string, number: string) =>
      look(async (tx, now) => {
        const bill = await tx.wholesale.bill({ number });
        if (!bill || (bill.shopId !== null && bill.shopId !== shopId)) throw new NotFound("invoice");
        const [shop] = await tx.shopping.shops([shopId]);
        const seen = await whole(tx, bill, now, shopId);
        if (!shop || (seen.orders.length === 0 && seen.credits.length === 0)) throw new NotFound("invoice");
        const today = localTime(now, shop.timeZone).day;
        const last = bill.remindedAt && localTime(bill.remindedAt, shop.timeZone).day;
        return {
          ...seen,
          shop,
          today,
          howToPay: (await tx.wholesale.offer(shopId))?.howToPay ?? null,
          mayRemind: bill.shopId === shopId && seen.late > 0 && mayRemindAgain(last, today),
        };
      }),
  };

  /** The next roast of any of its coffees, and when it leaves. */
  function nextOf(s: Supplier) {
    const [roast] = s.list.flatMap((c) => c.roasts).sort((a, b) => (a.roastOn < b.roastOn ? -1 : 1));
    return roast && s.way ? { roast, goesOutOn: goesOutOn(s.way, daysOf(roast, s.shop.timeZone)) } : null;
  }
  async function withShops(tx: Tx, orders: readonly WholesaleOrder[]) {
    const shops = await shopsOf(
      tx,
      orders.map((o) => o.shopId),
    );
    return orders.flatMap((order) => {
      const shop = shops.get(order.shopId);
      return shop ? [{ order, shop }] : [];
    });
  }
  async function withCompanies(tx: Tx, orders: readonly WholesaleOrder[]) {
    const companies = new Map<string, Company>();
    for (const id of new Set(orders.map((o) => o.companyId))) {
      const company = await tx.wholesale.company({ id });
      if (company) companies.set(id, company);
    }
    return orders.flatMap((order) => {
      const company = companies.get(order.companyId);
      return company ? [{ order, company }] : [];
    });
  }
  /** Names of what is in regular orders, also of a coffee that is off the list. */
  async function namesOf(tx: Tx, regulars: readonly WholesaleRegular[]): Promise<Record<string, string>> {
    return tx.wholesale.names([...new Set(regulars.flatMap((r) => r.lines.map((l) => l.rowId)))]);
  }
}
export type { Supplier };
