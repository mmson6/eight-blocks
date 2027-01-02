import { type CostKind, TREATMENT } from "../../business/costs";
import { perDay, shopCostsFor } from "../../business/kept";
import { putAside, salesTaxDueOn, taxIn, toPayFor } from "../../business/tax";
import { putAsideTitle, taxTitle } from "../../business/titles";
import { whatIf } from "../../business/what-if";
import { certificateUntil } from "../../shared/certificate";
import { type Cents, cents, dollarsThatAddUp } from "../../shared/money";
import { periodAfter } from "../../shared/period";
import {
  addDays,
  addMonths,
  daysBetween,
  firstOfMonth,
  lastOfMonth,
  monthOf,
  type PlainDate,
  plainDate,
} from "../../shared/plain-date";
import { NotFound } from "../../shared/refused";
import type { ExpenseRow, RegularRow } from "./desk";
import { isShopCost, nextDue, type OpenNumbers, regularNow, type SalesTaxNow } from "./open";
import { keepsPast } from "./regular-costs";
import { whatIfBase } from "./review";

// "Costs" and "Tax" (Web 17.1 to 17.8). What left the bank is one thing, what a week cost is another one: these pages
// show the first, the review the second.

const whole = (amount: number): number => Math.round(amount / 100);
/** Costs that a page counts from the sales. Nobody types them. */
export type CountedCost = "fees" | "postage_own";
type Category = CostKind | CountedCost;

const isPlanned = (e: ExpenseRow, today: PlainDate): boolean => e.paidOn > today;

/** Where the money of a month went (Web 17.1). */
export function costsPage(at: OpenNumbers, key: string | null = null) {
  const { book, desk, today } = at;
  const paid = desk.expenses.filter((e) => !isPlanned(e, today));
  const months = [...new Set(paid.map((e) => monthOf(e.paidOn)))].sort();
  const lastOver = monthOf(addMonths(firstOfMonth(monthOf(today)), -1));
  const month = key ?? (months.includes(lastOver) ? lastOver : (months.at(-1) ?? monthOf(today)));
  const first = months[0] ?? month;
  if (month > monthOf(today) || month < first) throw new NotFound("month");

  /** `until`: only as far as this day of the month. */
  const sums = (m: string, until?: string): Map<Category, number> => {
    const by = new Map<Category, number>();
    for (const e of paid) {
      if (monthOf(e.paidOn) === m && (!until || e.paidOn.slice(8) <= until))
        by.set(e.category, (by.get(e.category) ?? 0) + e.amount);
    }
    if (book.firstWeek !== null && lastOfMonth(m) >= book.firstWeek) {
      const day = `${m}-${until}` as PlainDate;
      const end = m === monthOf(today) ? today : until && day < lastOfMonth(m) ? day : null;
      const n = end ? book.numbers(firstOfMonth(m), addDays(end, -1)) : book.month(m);
      if (n.fees > 0) by.set("fees", n.fees);
      if (n.postage > 0) by.set("postage_own", n.postage);
    }
    return by;
  };
  const now = sums(month);
  const before = Array.from({ length: 6 }, (_, i) => monthOf(addMonths(firstOfMonth(month), -1 - i))).filter(
    (m) => m >= first,
  );
  const past = before.map((m) => sums(m));
  const usualOf = (c: Category): number | null =>
    past.length < 3 ? null : past.reduce((n, p) => n + (p.get(c) ?? 0), 0) / past.length;
  const kinds = [...now].sort((a, b) => b[1] - a[1]);
  const total = kinds.reduce((n, [, v]) => n + v, 0);
  const averageOf = (all: readonly Map<Category, number>[]) =>
    all.length < 3
      ? null
      : all.reduce((n, p) => n + [...p.values()].reduce((a, b) => a + b, 0), 0) / all.length;
  const usual = averageOf(past);
  /** What stands out against a usual month, the largest first. */
  const stands = kinds
    .flatMap(([c, v]) => {
      const u = usualOf(c);
      return u !== null && v - u > 20_000 ? [{ category: c, cents: cents(Math.round(v - u)) }] : [];
    })
    .sort((a, b) => b.cents - a.cents)
    .slice(0, 2);

  const over = lastOfMonth(month) < today;
  // A month that goes on is compared with the same days of the months before.
  const usualSoFar = over ? null : averageOf(before.map((m) => sums(m, today.slice(8))));
  const share = (m: string) => {
    const n = book.month(m);
    if (n.sales <= 0 || n.missing.length > 0) return null;
    const parts = [
      n.kept,
      n.beans,
      n.packaging + n.fees + n.postage + n.notSold - n.drinks.left,
      n.shop + n.oneOffs,
    ];
    const [kept = 0, beans = 0, bag = 0, shop = 0] = dollarsThatAddUp(
      parts.map((p) => cents(Math.round((p / n.sales) * 10_000))),
      100,
    );
    return { month: m, kept, beans, bag, shop, oneOffs: n.oneOffs, shopCents: n.shop };
  };
  const year = monthOf(addMonths(firstOfMonth(month), -12));
  const canCompare = book.firstWeek !== null && firstOfMonth(year) >= addDays(book.firstWeek, -6);
  const dollar =
    over && book.firstWeek !== null && firstOfMonth(month) >= addDays(book.firstWeek, -6)
      ? share(month)
      : null;
  const base = whatIfBase(at);
  const green10 = base ? whatIf(base, { price: 0, bags: 0, green: 10, shop: 0 }) : null;
  const list = paid.filter((e) => monthOf(e.paidOn) === month);
  return {
    month,
    isOver: over,
    older: month > first ? monthOf(addMonths(firstOfMonth(month), -1)) : null,
    newer: month < monthOf(today) ? monthOf(addMonths(firstOfMonth(month), 1)) : null,
    total: cents(Math.round(total)),
    usual: usual === null ? null : cents(Math.round(usual)),
    usualSoFar: usualSoFar === null ? null : cents(Math.round(usualSoFar)),
    stands,
    kinds: kinds.map(([category, v]) => {
      const u = usualOf(category);
      return { category, cents: cents(Math.round(v)), usual: u === null ? null : cents(Math.round(u)) };
    }),
    dollar: dollar ? { now: dollar, before: canCompare ? share(year) : null } : null,
    /** What a tenth more for green would take from a week. */
    greenUp: green10 ? cents(green10.now - green10.after) : null,
    payments: list.map((e) => ({
      id: e.id,
      on: e.paidOn,
      paidTo: e.paidTo,
      note: e.note,
      category: e.category,
      cents: e.amount,
      receiptId: e.receiptId,
    })),
    withoutReceipt: list.filter((e) => e.receiptId === null).length,
    waiting: desk.receipts.map((r) => ({
      id: r.id,
      from: r.from ?? r.words.paidTo,
      cents: r.words.currency === null ? r.words.amount : null,
      on: r.on,
      cameBy: r.cameBy,
    })),
    planned: desk.expenses
      .filter((e) => isPlanned(e, today))
      .map((e) => ({ id: e.id, on: e.paidOn, paidTo: e.paidTo, category: e.category, cents: e.amount })),
    greenOnShelf:
      list.filter((e) => TREATMENT[e.category] === "bag" && e.category === "green").at(0)?.paidOn ?? null,
    oneOff:
      list.find((e) => e.regularId === null && e.lastsYears === null && TREATMENT[e.category] === "week")
        ?.note ?? null,
  };
}

/** One payment, to change it. */
export function expensePage(at: OpenNumbers, id: string) {
  const e = at.desk.expenses.find((x) => x.id === id);
  if (!e) throw new NotFound("cost");
  return {
    id: e.id,
    paidOn: e.paidOn,
    paidTo: e.paidTo,
    category: e.category,
    cents: e.amount,
    note: e.note,
    lastsYears: e.lastsYears,
    regularId: e.regularId,
    receiptId: e.receiptId,
  };
}

/** What comes back by itself (Web 17.4). */
export async function regularPage(at: OpenNumbers) {
  const { desk, today } = at;
  const running = desk.regular.filter((r) => r.endedOn === null || r.endedOn >= today);
  // A new rent from June on is on the list already, and counts from June on.
  const comes = running.filter((r) => r.startsOn !== null && r.startsOn > today);
  const shop = running.filter((r) => isShopCost(r.category) && !comes.includes(r));
  /** The same cost with its new amount. */
  const followedBy = (r: RegularRow) => {
    const next = comes.find(
      (c) => r.endedOn !== null && c.name === r.name && c.startsOn === addDays(r.endedOn, 1),
    );
    return next ? { id: next.id, from: next.nextOn, cents: next.amount } : null;
  };
  const rows = shop.map((r) => {
    const { amount, bills, varies } = regularNow(desk, r);
    return {
      followedBy: followedBy(r),
      id: r.id,
      name: r.name,
      category: r.category,
      cents: amount,
      typed: r.amount,
      /** Worked out from so many bills. */
      bills: varies && bills.length >= 3 ? Math.min(12, bills.length) : 0,
      every: r.every,
      nextOn: nextDue(r, today),
      week: shopCostsFor([{ name: r.name, amountCents: amount, every: r.every }], 7),
    };
  });
  // The largest first: that is where a look is worth the time.
  rows.sort((x, y) => y.week - x.week || (x.name < y.name ? -1 : 1));
  const total = shopCostsFor(
    rows.map((r) => ({ name: r.name, amountCents: r.cents, every: r.every })),
    7,
  );
  // Machines that last for years are part of the shop, too. Their part stands on its own line.
  const lasting = desk.expenses
    .filter((e) => e.lastsYears !== null && addDays(e.paidOn, (e.lastsYears ?? 0) * 365) >= today)
    .map((e) => ({
      id: e.id,
      name: e.note ?? e.paidTo,
      cents: e.amount,
      years: e.lastsYears ?? 1,
      since: e.paidOn,
      week: cents(Math.round((e.amount * 7) / ((e.lastsYears ?? 1) * 365))),
    }));
  const all = cents(total + lasting.reduce((n, l) => n + l.week, 0));
  const shown = dollarsThatAddUp([...rows.map((r) => r.week), ...lasting.map((l) => l.week)], whole(all));
  const steps = await at.steps();
  const has = (kind: "bill_jumped" | "renewal", id: string) =>
    desk.steps.some(
      (a) => a.kind === kind && a.about.startsWith(id) && (a.showAgainOn ?? addDays(a.on, 28)) > today,
    );
  const own = running.filter((r) => !isShopCost(r.category) && !comes.includes(r));
  const followed = new Set([...shop, ...own].flatMap((r) => followedBy(r)?.id ?? []));
  return {
    title:
      rows.length === 0
        ? "What comes back by itself"
        : `The shop costs $${whole(all).toLocaleString("en-US")} a week`,
    weekCents: all,
    rows: rows.map((r, i) => ({ ...r, week: shown[i] ?? 0 })),
    lasting: lasting.map((l, i) => ({ ...l, week: shown[rows.length + i] ?? 0 })),
    /** Their own pay and a loan: not a cost of the shop, and in the plan for the bank all the same. */
    own: own.map((r) => ({
      id: r.id,
      name: r.name,
      category: r.category,
      cents: r.amount,
      every: r.every,
      nextOn: nextDue(r, today),
      followedBy: followedBy(r),
    })),
    /** Costs that begin later and replace nothing. */
    later: comes
      .filter((r) => !followed.has(r.id))
      .map((r) => ({
        id: r.id,
        name: r.name,
        category: r.category,
        cents: r.amount,
        every: r.every,
        from: r.nextOn,
      })),
    look: [
      ...steps.flatMap((s) =>
        s.kind === "bill_jumped" && !has("bill_jumped", s.about)
          ? [
              {
                kind: "bill_jumped" as const,
                about: s.about,
                name: s.detail.name,
                cents: s.detail.cents,
                usual: s.detail.usual,
                on: s.detail.on,
                percent: Math.round((s.detail.cents / s.detail.usual - 1) * 100),
              },
            ]
          : [],
      ),
      ...rows.flatMap((r) => {
        // A year's bill of $500 or more, up to half a year ahead: early enough to ask somebody else.
        if (r.every !== "year" || r.cents < 50_000 || !r.nextOn || has("renewal", r.id)) return [];
        const days = daysBetween(today, r.nextOn);
        if (days < 0 || days > 183) return [];
        const remind = addMonths(firstOfMonth(monthOf(r.nextOn)), -2);
        return [
          {
            kind: "renewal" as const,
            about: r.id,
            name: r.name,
            cents: r.cents,
            usual: r.cents,
            on: r.nextOn,
            percent: 0,
            ...(remind > today ? { remindOn: remind } : {}),
          },
        ];
      }),
    ],
    perDay: cents(
      Math.round(
        shop.reduce((n, r) => n + perDay({ name: r.name, amountCents: r.amount, every: r.every }), 0),
      ),
    ),
  };
}
export function regularRowPage(at: OpenNumbers, id: string) {
  const r = at.desk.regular.find((x) => x.id === id);
  if (!r) throw new NotFound("cost");
  return {
    id: r.id,
    name: r.name,
    category: r.category,
    cents: r.amount,
    every: r.every,
    nextOn: nextDue(r, at.today) ?? r.nextOn,
    startsOn: r.startsOn,
    endedOn: r.endedOn,
    keepsPast: keepsPast(r, at.today),
  };
}

/** The lines for the state's form (Web 17.5). `from`: a period that is filed already. */
export async function salesTaxPage(at: OpenNumbers, from: PlainDate | null = null) {
  const { desk, today, shop, every, book } = at;
  if (!shop.tax) return { ready: false as const };
  const tax = from === null ? await at.salesTax() : await at.taxFor(at.returnFrom(from));
  if (!tax) return { ready: false as const };
  const next = periodAfter(every, tax);
  const last = desk.filings.find((f) => f.filedOn !== null && f.until === addDays(tax.from, -1));
  const late = last && !tax.filed ? (await at.taxFor(at.returnFrom(last.from)))?.filed?.since : null;
  const { rules } = shop.tax;
  const isOver = tax.until < today;
  const running = isOver ? await runningTax(at, next.from) : null;
  const rates = [...new Set(tax.parts.map((p) => p.groceryRateBps))];
  const general = tax.parts.at(-1)?.generalRateBps ?? 0;
  const payout = shop.payouts.find((p) => p.kind === "sales_tax") ?? null;
  const earlier = desk.filings.filter((f) => f.filedOn !== null && f.from !== tax.from);
  const perMonth =
    tax.parts.length > 0 ? (tax.sheet.generalTax + tax.sheet.groceriesTax) / tax.parts.length : 0;
  return {
    ready: true as const,
    title: isOver
      ? taxTitle(tax.sheet.toPay, tax.dueOn, today, tax.filed !== null)
      : `$${whole(tax.sheet.toPay).toLocaleString("en-US")} so far`,
    from: tax.from,
    until: tax.until,
    isOver,
    dueOn: tax.dueOn,
    every,
    everyIsKnown: desk.setting.salesTaxEvery !== null,
    filed: tax.filed,
    /** The return before this one is not right anymore. */
    before: last && late ? { from: last.from, until: last.until, since: late } : null,
    form: {
      name: shop.tax.form,
      site: shop.tax.site,
      url: shop.tax.siteUrl,
      resale: shop.tax.resaleForm,
      lines: { ...shop.tax.lines },
    },
    state: shop.region,
    town: shop.town,
    sheet: { ...tax.sheet },
    /** By the day on which it is filed. */
    toPay: {
      onTime: toPayFor(taxIn(tax.sheet), rules, false).toPay,
      late: toPayFor(taxIn(tax.sheet), rules, true).toPay,
    },
    resale: tax.filed
      ? cents(Math.max(0, tax.sheet.comesOff - tax.sheet.groceriesTax - tax.sheet.generalTax))
      : tax.buyers.resale,
    drinkers: tax.buyers.taxed,
    groceryRates: rates,
    /** The rate changed in the middle: from this day on it was the last one. */
    changedOn: rates.length > 1 ? changeDay(at, tax) : null,
    generalRateBps: general,
    discountBps: rules.onTimeDiscountBps,
    onTime: today <= tax.dueOn,
    gaps: tax.gaps.map((g) => ({ place: g.place, days: [...g.days] })),
    buyers: desk.buyers.map((b) => ({
      id: b.id,
      name: b.name,
      email: b.email,
      sellsItOn: b.sellsItOn,
      certificate: b.certificate,
      certificateFrom: b.certificateFrom,
      endsOn: b.certificateFrom === null ? null : certificateUntil(b.certificateFrom),
      hasPaper: b.hasPaper,
      bought: b.sellsItOn ? null : (b.bought.get(tax.from) ?? null),
    })),
    business: tax.business.map((b) => ({
      id: b.accountId,
      name: b.name,
      sellsItOn: b.sellsItOn,
      endsOn: b.sellsItOn && b.certificateFrom ? certificateUntil(b.certificateFrom) : null,
      bought: cents(b.bought),
    })),
    sellsWholesale: book.sellsAt("wholesale"),
    townNote: shop.taxNote,
    here: { coffee: tax.here.coffee, tax: tax.here.tax },
    filedBy: shop.taxFiledBy,
    marketplaceFrom: shop.tax.marketplaceFrom,
    payout,
    running,
    next: { from: next.from, until: next.until, dueOn: salesTaxDueOn(next.until, rules) },
    aMonth: cents(Math.round(perMonth)),
    earlier: earlier.map((f) => ({
      from: f.from,
      until: f.until,
      taxed: cents(Math.round(f.sheet.taxed ?? 0)),
      paid: f.paid,
      filedOn: f.filedOn,
      confirmation: f.confirmation,
    })),
  };
}
/** What the counter and the website collected since the period began. It is the state's money. */
async function runningTax(at: OpenNumbers, from: PlainDate) {
  const { book, today } = at;
  if (from > today) return null;
  const n = book.numbers(from, addDays(today, -1));
  const own = n.places.reduce(
    (a, p) => a + (p.place === "counter" || p.place === "website" ? p.sales : 0),
    0,
  );
  const rate = (await at.taxFor({ from, until: lastOfMonth(monthOf(from)) }))?.parts[0]?.groceryRateBps ?? 0;
  return { since: from, cents: cents(Math.round((own * rate) / 10_000)) };
}
const changeDay = (at: OpenNumbers, tax: SalesTaxNow): PlainDate | null => {
  const last = tax.parts.at(-1)?.groceryRateBps;
  const first = tax.parts.find((p) => p.groceryRateBps === last);
  return first ? firstOfMonth(first.month) : at.today;
};

/** A part of what was kept, moved to a second account (Web 17.7). */
export function incomeTaxPage(at: OpenNumbers) {
  const { book, desk, today } = at;
  const bps = desk.setting.incomeTaxBps;
  const complete = book.firstWeek !== null && book.firstWeek <= book.lastWeek;
  const week = complete ? book.week(book.lastWeek) : null;
  const kept = week && week.missing.length === 0 ? week.kept : null;
  const aside = bps === null || kept === null ? null : putAside(kept, bps);
  const next = at.incomeTax();
  const parts = at.taxParts.filter((p) => p.dueOn >= addDays(today, -45)).slice(0, 4);
  const moved = desk.asides.find((a) => a.kind === "put_aside" && a.on > addDays(book.lastWeek, 6));
  return {
    title:
      aside === null ? "A part of it belongs to the tax office" : putAsideTitle(aside, moved !== undefined),
    today,
    bps,
    kept,
    aside,
    /** Already moved for this week. */
    movedOn: moved?.on ?? null,
    next: next && {
      from: next.from,
      dueOn: next.dueOn,
      needed: next.needed,
      aside: next.aside,
    },
    parts: parts.map((p) => {
      const paid = desk.asides.find((a) => a.kind === "paid" && a.forDue === p.dueOn);
      const isNext = next?.dueOn === p.dueOn;
      return {
        from: p.from,
        until: p.until,
        dueOn: p.dueOn,
        cents: paid ? paid.amount : isNext ? (next?.needed ?? null) : null,
        paidOn: paid?.on ?? null,
        isNext,
      };
    }),
  };
}

/** One folder for the accountant (Web 17.8). */
export async function yearPage(at: OpenNumbers, wanted: number | null = null) {
  const { book, desk, today } = at;
  const thisYear = Number(today.slice(0, 4));
  const first = book.firstWeek === null ? thisYear : Number(addDays(book.firstWeek, 6).slice(0, 4));
  const from = Math.min(first, Number((desk.oldest ?? today).slice(0, 4)));
  // In the first half of a year the accountant wants the one before.
  const year = wanted ?? (thisYear - 1 >= from && today.slice(5) < "07-01" ? thisYear - 1 : thisYear);
  if (year < from || year > thisYear) throw new NotFound("year");
  const inYear = (d: PlainDate) => d.startsWith(`${year}-`);
  const paid = desk.expenses.filter((e) => inYear(e.paidOn) && e.paidOn <= today);
  const months = book.monthsWithNumbers().filter((m) => m.startsWith(`${year}-`) && lastOfMonth(m) < today);
  const lastDay = plainDate(`${year}-12-31`);
  const filings = desk.filings.filter((f) => inYear(f.from) && f.filedOn !== null);
  const own = desk.years.find((y) => y.year === year) ?? null;
  const isOver = lastDay < today;
  const greenLb = desk.lots.reduce((n, l) => n + (book.onHand(l.id, isOver ? lastDay : today) ?? 0), 0);
  const greenCents = desk.lots.reduce((n, l) => {
    const day = isOver ? lastDay : today;
    return n + (book.onHand(l.id, day) ?? 0) * (book.greenPrice(l.id, day) ?? 0);
  }, 0);
  const shelf = desk.shelf.filter((s) => s.on === lastDay);
  const pays = await at.tx.numbers.paidHere(at.shop.id, plainDate(`${year}-01-01`), lastDay);
  return {
    year,
    years: Array.from({ length: thisYear - from + 1 }, (_, i) => thisYear - i),
    isOver,
    months: months.length,
    places: book.facts.sold.length > 0 || book.facts.typed.length > 0,
    payments: paid.length,
    withoutReceipt: paid.filter((e) => e.receiptId === null).length,
    filings: filings.length,
    withoutNumber: filings.filter((f) => !f.confirmation).length,
    greenLb: Math.round(greenLb),
    greenCents: cents(Math.round(greenCents)),
    shelfBags: shelf.length === 0 ? null : shelf.reduce((n, s) => n + s.bags, 0),
    miles: own?.miles ?? null,
    homeOffice: own?.homeOffice ?? null,
    soldHere: pays.length > 0,
  };
}

/** A photo of a receipt, and the payment it may belong to (Web 17.3). */
export function receiptMatch(
  at: OpenNumbers,
  words: { readonly amount: Cents | null; readonly paidOn: PlainDate | null; readonly paidTo: string | null },
) {
  if (words.amount === null) return null;
  const same = at.desk.expenses.filter((e) => e.receiptId === null && e.amount === words.amount);
  const near = same
    .map((e) => ({ e, days: words.paidOn === null ? 0 : Math.abs(daysBetween(e.paidOn, words.paidOn)) }))
    .filter((x) => x.days <= 10)
    .sort((a, b) => a.days - b.days)[0];
  return near ? { id: near.e.id, paidTo: near.e.paidTo, on: near.e.paidOn, cents: near.e.amount } : null;
}
