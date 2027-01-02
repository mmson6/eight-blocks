import { type Bank, type BankInput, bankPlan, type RegularDue } from "../../business/bank";
import { type Book, openBook } from "../../business/book";
import type { CostKind } from "../../business/costs";
import { usualBill } from "../../business/costs";
import type { OwnPlace } from "../../business/facts";
import { type FoundStep, findSteps } from "../../business/find-steps";
import { incomeTaxFor, incomeTaxParts } from "../../business/income-tax";
import { coffeeWords } from "../../business/names";
import {
  bagsAhead,
  type LotAhead,
  type LotTerms,
  lotsAhead,
  type Outlook,
  type OutlookInput,
  ordersAhead,
} from "../../business/outlook";
import { type People, whoComesBack } from "../../business/people";
import { usualWeek } from "../../business/review";
import { isUnusual, LOSS_FROM_BATCHES, lossOf, usualLoss } from "../../business/roast-loss";
import { type Step, threeThings } from "../../business/steps";
import {
  type SalesTaxInput,
  type SalesTaxSheet,
  salesTaxDueOn,
  salesTaxSheet,
  taxIn,
  usualFiling,
  wholesaleForTax,
} from "../../business/tax";
import type { UnitOfWork } from "../../ports/unit-of-work";
import { taxRateOn } from "../../pricing/tax-rate";
import type { Clock } from "../../shared/clock";
import { PLAN_WEEKS } from "../../shared/limits";
import { localTime } from "../../shared/local-time";
import { type Cents, cents } from "../../shared/money";
import { type FilesEvery, type Period, periodBefore, periodOf } from "../../shared/period";
import {
  addDays,
  addMonths,
  daysBetween,
  lastOfMonth,
  mondayOf,
  monthOf,
  type PlainDate,
  weekday,
} from "../../shared/plain-date";
import type { Who } from "../../shared/who";
import type { Tx } from "../tx";
import type { BusinessMonth, BusinessOwes, Desk, FarBack, NumbersShop, RegularRow } from "./desk";
import { seasonOf } from "./season";

// Opens the numbers of one shop for one page: what is on the desk, the book, and what comes next. Each part is worked
// out once and only when a page asks for it.

export interface NumbersDeps {
  readonly unit: UnitOfWork<Tx>;
  readonly clock: Clock;
}
/** Somebody of the team who asks, or the nightly job. */
export interface NumbersFor {
  readonly who: Who;
  readonly shopId: string;
}

export interface SalesTaxNow extends Period {
  readonly dueOn: PlainDate;
  readonly every: FilesEvery;
  readonly sheet: SalesTaxSheet;
  /** Days on which one of their own places sold something, or nothing, and nobody has told us. */
  readonly gaps: readonly { readonly place: OwnPlace; readonly days: readonly PlainDate[] }[];
  readonly buyers: ReturnType<typeof wholesaleForTax>;
  /** Who ordered here in this period, known to the cent. */
  readonly business: ReturnType<typeof byCompany>;
  readonly parts: readonly (SalesTaxInput & { readonly month: string })[];
  /** Ours, while the shop files it. */
  readonly here: { readonly coffee: Cents; readonly tax: Cents };
  readonly filed: {
    readonly on: PlainDate;
    readonly paid: Cents | null;
    readonly confirmation: string | null;
    /** What came in, or went out again, for these days after the form was sent. Null: nothing. */
    readonly since: { readonly sold: Cents; readonly tax: Cents } | null;
  } | null;
}

export type OpenNumbers = Awaited<ReturnType<typeof openNumbers>>;

/** A cost that has a bill of its own each time. Three bills say more than what was typed. */
export function regularNow(
  desk: Pick<Desk, "expenses">,
  r: RegularRow,
): { readonly amount: Cents; readonly bills: readonly Cents[]; readonly varies: boolean } {
  const bills = desk.expenses
    .filter((e) => e.regularId === r.id)
    .map((e) => e.amount)
    .reverse();
  const varies = bills.length >= 2 && new Set(bills.slice(-12)).size > 1;
  return { amount: bills.length >= 3 ? (usualBill(bills) ?? r.amount) : r.amount, bills, varies };
}
/** The next day on which it is due. A day that has passed moves on by itself. */
export function nextDue(
  r: Pick<RegularRow, "nextOn" | "every" | "endedOn">,
  today: PlainDate,
): PlainDate | null {
  const step: Record<RegularRow["every"], (n: number) => PlainDate> = {
    week: (n) => addDays(r.nextOn, 7 * n),
    month: (n) => addMonths(r.nextOn, n),
    quarter: (n) => addMonths(r.nextOn, 3 * n),
    year: (n) => addMonths(r.nextOn, 12 * n),
  };
  for (let n = 0; n < 1000; n++) {
    const day = step[r.every](n);
    if (r.endedOn !== null && day > r.endedOn) return null;
    if (day >= today) return day;
  }
  return null;
}

const NOT_THE_SHOP: readonly CostKind[] = ["owner_pay", "loan_payback", "sales_tax", "income_tax"];
/** Rent, wages and the like: what counts a little every day. Their own pay does not. */
export const isShopCost = (kind: CostKind): boolean => !NOT_THE_SHOP.includes(kind);

/** A late bill comes in a week, we say. What is paid here comes with the payout of the week after. */
function comesOn(bill: BusinessOwes, today: PlainDate): PlainDate {
  const paid = bill.dueOn < today ? addDays(today, 7) : bill.dueOn;
  return bill.isOurs ? addDays(mondayOf(paid), 11) : paid;
}

/** Each company once with what it drank, and once with what it sells on. */
function byCompany(rows: readonly BusinessMonth[]) {
  const all = new Map<
    string,
    {
      accountId: string;
      name: string;
      sellsItOn: boolean;
      certificateFrom: PlainDate | null;
      bought: number;
    }
  >();
  for (const r of rows) {
    const key = `${r.accountId} ${r.taxed}`;
    const before = all.get(key);
    all.set(key, {
      accountId: r.accountId,
      name: r.company,
      sellsItOn: !r.taxed,
      certificateFrom: r.certificateFrom,
      bought: (before?.bought ?? 0) + r.amount,
    });
  }
  return [...all.values()]
    .map((b) => ({ ...b, bought: Math.max(0, b.bought) }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

export async function openNumbers(tx: Tx, shopId: string, now: Date, far?: FarBack) {
  const shop: NumbersShop = await tx.numbers.shop(shopId);
  const today = localTime(now, shop.timeZone).day;
  const desk: Desk = await tx.numbers.desk(shopId, shop.timeZone, far);
  const book: Book = openBook(await tx.numbers.facts(shopId, today, shop.timeZone, far));

  const plan: OutlookInput = {
    events: desk.events,
    daysOff: shop.daysOff,
    openDays: shop.openDays,
    everyYear: desk.notes.filter((n) => n.everyYear).map((n) => n.on),
  };
  const running = desk.lots.filter((l) => !l.closed);
  const lots: LotTerms[] = running.map((l) => ({
    id: l.id,
    supplierId: l.supplierId,
    leadDays: desk.suppliers.find((s) => s.id === l.supplierId)?.leadDays ?? 14,
    safetyDays: l.safetyDays,
    bagLb: l.bagLb,
    isLast: l.isLast,
    onItsWayLb: desk.bought.reduce(
      (n, b) => n + (b.lotId === l.id && b.arrivedOn === null ? b.pounds : 0),
      0,
    ),
  }));
  const coffeeWord = coffeeWords(book.facts.coffees);
  const lotWord = coffeeWords(desk.lots);

  const outlook = once((): Outlook | null => bagsAhead(book, plan, PLAN_WEEKS));
  const lotPlans = once((): LotAhead[] => lotsAhead(book, plan, lots));
  const until = addDays(mondayOf(today), 7 * PLAN_WEEKS - 1);
  const orders = once(() => ordersAhead(book, plan, lots, until));
  const usual = once(() => usualWeek(book));

  const every: FilesEvery = desk.setting.salesTaxEvery ?? guessEvery(book, shop);
  /** The newest first. Each has its own two days, because a state can change how often a shop files. */
  const filings = desk.filings.filter((f) => f.filedOn !== null);
  const lastIn = (p: Period) => filings.find((f) => f.from <= p.until && f.until >= p.from);
  /** What of this period comes after the last return in it. Null: nothing. What lies before the first one was filed without us. */
  const openPart = (p: Period): Period | null => {
    const filed = lastIn(p);
    if (!filed) return p;
    return filed.until >= p.until ? null : { from: addDays(filed.until, 1), until: p.until };
  };
  /** The return that begins on this day, or else the one that its period waits for, or else the last one in it. */
  const returnFrom = (from: PlainDate): Period => {
    const period = periodOf(every, from);
    const it = filings.find((f) => f.from === from) ?? openPart(period) ?? lastIn(period) ?? period;
    return { from: it.from, until: it.until };
  };

  /** The return for one period: from what was sold, month by month, with the rate that each month had. */
  const taxFor = async (period: Period): Promise<SalesTaxNow | null> => {
    if (!shop.tax) return null;
    const { rules } = shop.tax;
    const months: string[] = [];
    for (let d = period.from; d <= period.until; d = addMonths(d, 1)) months.push(monthOf(d));
    const paid = await tx.numbers.paidHere(shopId, period.from, period.until);
    const place = { region: shop.region, town: shop.town };
    // What we file ourselves is nothing for the form of the shop.
    const business = desk.business.months.filter((b) => months.includes(b.month) && !b.weFile);
    const ourOwn = (month: string): number =>
      desk.business.months.reduce((n, b) => n + (b.month === month && b.weFile ? b.amount : 0), 0);
    const cafesIn = (month: string): number =>
      Math.max(
        0,
        (book.month(month).places.find((p) => p.place === "wholesale")?.sales ?? 0) - ourOwn(month),
      );
    const wholesale = cents(months.reduce((n, m) => n + cafesIn(m), 0));
    const known = business.reduce((n, b) => n + (b.taxed ? Math.max(0, b.amount) : 0), 0);
    const rest = Math.max(0, wholesale - known);
    const buyers = wholesaleForTax(wholesale, [
      ...desk.buyers.map((b) => ({
        name: b.name,
        sellsItOn: b.sellsItOn,
        // Nobody can have drunk more than went out.
        bought: b.bought.has(period.from) ? cents(Math.min(b.bought.get(period.from) ?? 0, rest)) : null,
      })),
      // Who orders here is known to the cent.
      ...byCompany(business).map((b) => ({ ...b, bought: cents(Math.min(b.bought, wholesale)) })),
    ]);
    const parts = months.map((month) => {
      const m = book.month(month);
      const at = (p: "counter" | "website" | "wholesale") => m.places.find((x) => x.place === p)?.sales ?? 0;
      const ours = paid.reduce(
        (n, p) => n + (p.month === month && p.filedBy === "roastery" ? p.coffee + p.taxedPostage : 0),
        0,
      );
      const other = book.otherIn(month);
      const general = other.drinks + other.goods;
      const cafes = cafesIn(month);
      // What went to offices is taxed. It lies in the months like all of wholesale does.
      const resale = wholesale > 0 ? Math.round((cafes * buyers.resale) / wholesale) : 0;
      const last = lastOfMonth(month);
      return {
        month,
        sold: cents(at("counter") + at("website") + cafes + ours + general),
        resale: cents(resale),
        general: cents(general),
        groceryRateBps: taxRateOn(shop.taxRates, place, "groceries", last) ?? 0,
        generalRateBps: taxRateOn(shop.taxRates, place, "general", last) ?? 0,
      };
    });
    const filed = filings.find((f) => f.from === period.from && f.until === period.until) ?? null;
    const dueOn = salesTaxDueOn(period.until, rules);
    const live = salesTaxSheet(parts, rules, (filed?.filedOn ?? today) > dueOn);
    // What was filed stays as it was that day, whatever is typed later.
    const sheet = { ...live, ...(filed?.sheet as Partial<SalesTaxSheet> | undefined) };
    // Without the tax, whoever it was sold to: a café that leaves the list later is no sale that came in.
    const soldIn = (s: SalesTaxSheet) => s.tookIn - taxIn(s);
    // Pages know two years of sales (`FarBack`), and the rates since we looked them up. What is older is not missing, it is only not here.
    const isKnown =
      period.from >= addMonths(today, -24) &&
      taxRateOn(shop.taxRates, place, "groceries", lastOfMonth(monthOf(period.from))) !== null;
    const since = { sold: cents(soldIn(live) - soldIn(sheet)), tax: cents(taxIn(live) - taxIn(sheet)) };
    return {
      ...period,
      every,
      dueOn,
      sheet,
      gaps: await gapsIn(period),
      buyers,
      business: byCompany(business),
      parts,
      here: {
        coffee: cents(paid.reduce((n, p) => n + (p.filedBy === "roastery" ? p.coffee : 0), 0)),
        tax: cents(paid.reduce((n, p) => n + (p.filedBy === "roastery" ? p.tax : 0), 0)),
      },
      filed: filed?.filedOn
        ? {
            on: filed.filedOn,
            paid: filed.paid,
            confirmation: filed.confirmation,
            since: isKnown && since.sold !== 0 ? since : null,
          }
        : null,
    };
  };

  /** Also those from before they told us anything: the form asks for the whole period. */
  const gapsIn = async (period: Period): Promise<SalesTaxNow["gaps"]> => {
    const all = [
      { place: "counter" as const, days: await counterGaps(period) },
      ...(["website", "wholesale"] as const).map((place) => ({
        place,
        days: book.unknownDays(place, period.from, period.until),
      })),
    ];
    return all.filter((g) => g.days.length > 0);
  };
  /** The counter was open and sold nothing, or nobody told us about the week. */
  const counterGaps = async (period: Period): Promise<PlainDate[]> => {
    if (!book.sellsAt("counter")) return [];
    const last = period.until < today ? period.until : addDays(today, -1);
    const sold = new Set(await tx.numbers.soldDays(shopId, "counter", period.from, last, shop.timeZone));
    const days: PlainDate[] = [];
    for (let d = period.from; d <= last; d = addDays(d, 1)) {
      if (!shop.openDays.includes(weekday(d)) || sold.has(d)) continue;
      if (shop.daysOff.some((x) => x.from <= d && x.until >= d)) continue;
      if (
        book.facts.typed.some(
          (t) => t.place === "counter" && t.what === "coffee" && t.from <= d && t.until >= d,
        )
      ) {
        continue;
      }
      days.push(d);
    }
    return days;
  };

  /** The return that waits: the last one that is over and not filed. If all are filed, the last one. */
  const salesTax = once(async (): Promise<SalesTaxNow | null> => {
    if (!shop.tax) return null;
    const first = book.firstWeek;
    /** They sold here, and have our part of the tax from us. */
    const soldHere = async (p: Period) =>
      (await tx.numbers.paidHere(shopId, p.from, p.until)).some((x) => x.filedBy === "roastery");
    const period = periodBefore(every, periodOf(every, today));
    // Never before the shop told us or sold anything: those returns it filed without us.
    const running = periodOf(every, today);
    if ((first === null || period.until < first) && !(await soldHere(period)))
      return taxFor(openPart(running) ?? running);
    let waits = openPart(period);
    for (
      let p = periodBefore(every, period);
      // One that is long over and was never marked is not a surprise for today.
      daysBetween(p.until, today) <= 200;
      p = periodBefore(every, p)
    ) {
      const open = openPart(p);
      if (!open || ((first === null || p.from < first) && !(await soldHere(p)))) break;
      waits = open;
    }
    return taxFor(waits ?? returnFrom(filings[0]?.from ?? period.from));
  });

  const holidays = shop.tax?.rules.holidays ?? [];
  const year = Number(today.slice(0, 4));
  const taxParts = [...incomeTaxParts(year - 1, holidays), ...incomeTaxParts(year, holidays)];
  /** The payment of income tax that comes next, if a part is put aside at all. */
  const incomeTax = once(() => {
    const bps = desk.setting.incomeTaxBps;
    if (!bps) return null;
    const isPaid = (dueOn: PlainDate) => desk.asides.some((a) => a.kind === "paid" && a.forDue === dueOn);
    const next = taxParts.find((p) => p.dueOn >= addDays(today, -14) && !isPaid(p.dueOn));
    if (!next) return null;
    return {
      ...next,
      bps,
      needed: incomeTaxFor(book, next, bps),
      aside: cents(
        desk.asides.reduce(
          (n, a) => n + (a.kind === "put_aside" && a.forDue === next.dueOn ? a.amount : 0),
          0,
        ),
      ),
    };
  });

  const bank = once(async (): Promise<Bank | null> => {
    if (!desk.balance) return null;
    const tax = await salesTax();
    const income = incomeTax();
    const what = (lines: readonly { readonly lotId: string; readonly bags: number }[]) =>
      lines.map((l) => `${lotWord(l.lotId)} ${l.bags} ${l.bags === 1 ? "bag" : "bags"}`).join(", ");
    const payWhen = (supplierId: string | null) =>
      desk.suppliers.find((s) => s.id === supplierId)?.payWhen ?? "on_order";
    const input: BankInput = {
      balance: { on: desk.balance.on, cents: desk.balance.amount },
      floor: desk.setting.cashFloor,
      until,
      payouts: shop.payouts.map((p) => ({ on: p.on, cents: p.cents })),
      bills: desk.business.bills.map((b) => ({
        on: comesOn(b, today),
        name: `Invoice ${b.number}, ${b.company}`,
        cents: b.amount,
      })),
      regular: desk.regular
        .filter((r) => r.endedOn === null || r.endedOn >= today)
        .map((r): RegularDue => {
          const { amount, varies } = regularNow(desk, r);
          return {
            name: r.name,
            kind: r.category,
            amountCents: amount,
            every: r.every,
            nextOn: nextDue(r, desk.balance?.on ?? today) ?? r.nextOn,
            endsOn: r.endedOn,
            varies,
          };
        }),
      planned: [
        ...desk.expenses
          .filter((e) => e.paidOn > today && e.regularId === null)
          .map((e) => ({ on: e.paidOn, name: e.paidTo, cents: e.amount, kind: "planned" as const })),
        ...desk.bought.flatMap((b) => {
          const lot = desk.lots.find((l) => l.id === b.lotId);
          const when = payWhen(lot?.supplierId ?? null);
          if (b.arrivedOn !== null || !b.expectedOn || when === "on_order") return [];
          const on = addDays(b.expectedOn, when === "net_15" ? 15 : when === "net_30" ? 30 : 0);
          return [
            {
              on,
              name: `Green: ${lotWord(b.lotId)}, on its way`,
              cents: cents(Math.round(b.pounds * b.centsPerLb)),
              kind: "green" as const,
            },
          ];
        }),
      ],
      orders: orders().map((o) => ({ ...o, what: what(o.lines), payWhen: payWhen(o.supplierId) })),
      taxes: [
        ...(tax && !tax.filed && tax.dueOn >= today
          ? [
              {
                on: tax.dueOn,
                name: "Sales tax",
                cents: tax.sheet.toPay,
                kind: "sales_tax" as const,
                sure: tax.until < today,
              },
            ]
          : []),
        ...(income
          ? [
              {
                on: income.dueOn,
                name: "Income tax",
                cents: income.needed,
                kind: "income_tax" as const,
                sure: false,
              },
            ]
          : []),
      ],
      packaging: desk.expenses
        .filter((e) => e.category === "bags_labels" && e.paidOn <= today)
        .map((e) => ({ on: e.paidOn, cents: e.amount }))
        .reverse(),
    };
    return bankPlan(book, outlook(), input);
  });

  const people = once(async (): Promise<People> => {
    const { purchases, persons } = await tx.numbers.people(shopId, addDays(today, -730), shop.timeZone);
    return whoComesBack(purchases, persons, today);
  });

  /** What a coffee usually loses, from its own batches. Null under six of them. */
  const usualLossOf = (coffeeId: string) =>
    usualLoss(desk.batches.filter((b) => b.coffeeId === coffeeId && !b.gotAway).slice(0, LOSS_FROM_BATCHES));

  const steps = once(async (): Promise<FoundStep[]> => {
    const tax = await salesTax();
    const income = incomeTax();
    const money = await bank();
    const last = book.lastWeek;
    const recent = desk.batches.filter((b) => b.on >= last && !b.note && !b.because);
    return findSteps(book, {
      orders: orders(),
      lots: lotPlans(),
      leadDays: (lotId) => lots.find((l) => l.id === lotId)?.leadDays ?? 14,
      salesTax:
        tax && !tax.filed && tax.until < today
          ? {
              from: tax.from,
              until: tax.until,
              due: tax.dueOn,
              cents: tax.sheet.toPay,
              gaps: tax.gaps.map((g) => ({ place: g.place, days: g.days.length })),
            }
          : null,
      incomeTax: income && {
        from: income.from,
        until: income.until,
        due: income.dueOn,
        cents: income.needed,
      },
      taxRate: nextRate(shop, today),
      licenseEndsOn: shop.licenseEndsOn,
      pageUntil: new Map(shop.page.flatMap((p) => (p.until ? [[p.id, p.until] as const] : []))),
      bank: money?.plan.underFloorOn
        ? {
            tightOn: money.plan.lowest.on,
            cents: money.plan.lowest.balance,
            floor: desk.setting.cashFloor,
          }
        : null,
      renewals: desk.regular
        .filter((r) => r.every === "year" && isShopCost(r.category))
        .flatMap((r) => {
          const on = nextDue(r, today);
          return on ? [{ id: r.id, name: r.name, cents: regularNow(desk, r).amount, on }] : [];
        }),
      seasons: season()?.steps.map((x) => ({ what: x.what, on: x.on })) ?? [],
      oddBatches: recent.flatMap((b) => {
        const range = usualLossOf(b.coffeeId);
        if (!range || !isUnusual(b, range) || lossOf(b) < range.highBps) return [];
        return [
          {
            coffeeId: b.coffeeId,
            on: b.on,
            lossBps: lossOf(b),
            usualBps: range.usualBps,
            shortLb: b.greenLb * (1 - range.usualBps / 10_000) - b.roastedLb,
          },
        ];
      }),
      mistakes: shop.mistakes,
      people: await people(),
      usual: usual(),
      page: shop.page.filter((p) => !p.isSet).map((p) => p.id),
      priceChangedOn: new Map(
        [...shop.priceChanges].sort((a, b) => (a.on < b.on ? -1 : 1)).map((c) => [c.coffeeId, c.on] as const),
      ),
      hasSet: shop.page.some((p) => p.isSet),
      bills: desk.regular.flatMap((r) => {
        const { bills } = regularNow(desk, r);
        const latest = desk.expenses.find((e) => e.regularId === r.id && e.paidOn <= today);
        const before = usualBill(bills.slice(0, -1));
        return latest && before && bills.length >= 4
          ? [{ id: r.id, name: r.name, cents: latest.amount, usual: before, on: latest.paidOn }]
          : [];
      }),
      startedOn: desk.setting.startedOn,
      hasBills: hasBills(desk),
    });
  });
  const season = once(() => seasonOf(book, shop, desk, lots));

  /** Never more than three. What was answered stays away for a while. */
  const three = once(async (): Promise<FoundStep[]> => {
    const found = await steps();
    return threeThings(found, desk.steps, today).flatMap((s: Step) =>
      found.filter((f) => f.kind === s.kind && f.about === s.about),
    );
  });

  return {
    tx,
    now,
    today,
    shop,
    desk,
    book,
    plan,
    lots,
    until,
    every,
    coffeeWord,
    lotWord,
    outlook,
    lotPlans,
    orders,
    usual,
    taxFor,
    returnFrom,
    salesTax,
    taxParts,
    incomeTax,
    bank,
    people,
    usualLossOf,
    season,
    steps,
    three,
  };
}

/** Bills of the power company and others say more than a typed guess. */
export const hasBills = (desk: Pick<Desk, "expenses">): boolean =>
  desk.expenses.filter((e) => e.regularId !== null && e.receiptId !== null).length >= 3;

/** What the state usually asks for at this size, until the shop has typed what its letter says. */
function guessEvery(book: Book, shop: NumbersShop): FilesEvery {
  if (!shop.tax) return "quarter";
  const months = book.monthsWithNumbers().slice(-4, -1);
  if (months.length === 0) return "quarter";
  const rate =
    taxRateOn(shop.taxRates, { region: shop.region, town: shop.town }, "groceries", book.today) ?? 0;
  const sales = months.reduce((n, m) => {
    const all = book.month(m).places;
    return n + all.reduce((a, p) => a + (p.place === "wholesale" ? 0 : p.sales), 0);
  }, 0);
  return usualFiling(
    cents(Math.max(0, Math.round((sales / months.length) * (rate / 10_000)))),
    shop.tax.rules,
  );
}

/** The next new rate of their town for coffee, if one is known. Else the one that counts. */
function nextRate(shop: NumbersShop, today: PlainDate) {
  const same = (r: { readonly town: string }) => r.town.toLowerCase() === shop.town.toLowerCase();
  const all = shop.taxRates
    .filter((r) => r.kind === "groceries" && same(r))
    .sort((a, b) => (a.validFrom < b.validFrom ? -1 : 1));
  const it = all.find((r) => r.validFrom > today) ?? all.at(-1);
  return it ? { town: shop.town, rateBps: it.rateBps, from: it.validFrom, checkedOn: it.checkedOn } : null;
}

function once<T>(work: () => T): () => T {
  let known: { readonly value: T } | null = null;
  return () => {
    known ??= { value: work() };
    return known.value;
  };
}
