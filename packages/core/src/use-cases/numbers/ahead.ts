import { GRAMS_PER_LB, greenLbFor } from "../../business/bag";
import { lowestIn } from "../../business/bank";
import { averageOf } from "../../business/book";
import type { GreenPlan } from "../../business/green";
import {
  COVER_WEEKS,
  eventIn,
  type GreenOrder,
  greenAhead,
  growth,
  type LotAhead,
  lastPrice,
  lastsWith,
  type PlanEvent,
} from "../../business/outlook";
import { batchesFor, isUnusual, LOSS_OF_LEVEL_BPS, lossOf } from "../../business/roast-loss";
import { aheadTitle, cashTitle, expectTitle, greenTitle, seasonTitle } from "../../business/titles";
import { PLAN_WEEKS } from "../../shared/limits";
import { type Cents, cents } from "../../shared/money";
import { addDays, daysBetween, mondayOf, monthOf, type PlainDate, weekday } from "../../shared/plain-date";
import { NotFound } from "../../shared/refused";
import type { OpenNumbers } from "./open";
import { isShopCost, nextDue, regularNow } from "./open";

// "Plan ahead" (Web 16.1 to 16.13): what comes in the next ten weeks, and what can still be decided.

const SMALL_BAG_LB = 340.194 / GRAMS_PER_LB;

/** Lots with a name, soonest first, and what the page says about each. */
function lotRow(at: OpenNumbers, l: LotAhead) {
  const lot = at.desk.lots.find((x) => x.id === l.lotId);
  const counted = at.desk.counted.find((c) => c.lotId === l.lotId);
  return {
    id: l.lotId,
    name: lot?.name ?? "",
    word: at.lotWord(l.lotId),
    onHandLb: Math.round(l.onHandLb),
    aWeekLb: Math.round(l.aWeekLb),
    days: l.days,
    runsOutOn: l.runsOutOn,
    orderBy: l.isLast ? null : l.orderBy,
    orderIn: l.isLast || l.orderBy === null ? null : daysBetween(at.today, l.orderBy),
    state: l.state as GreenPlan["state"],
    isLast: l.isLast,
    bags: l.isLast ? 0 : l.bags,
    bagLb: l.bagLb,
    suggestLb: l.isLast ? 0 : l.suggestLb,
    suggestCents: l.isLast ? cents(0) : l.suggestCents,
    centsPerLb: at.book.greenPrice(l.lotId, at.today) ?? l.centsPerLb,
    worth: cents(Math.round(l.onHandLb * (at.book.greenPrice(l.lotId, at.today) ?? l.centsPerLb ?? 0))),
    countedOn: counted?.on ?? null,
  };
}
function orderRow(at: OpenNumbers, o: GreenOrder) {
  const supplier = at.desk.suppliers.find((s) => s.id === o.supplierId) ?? null;
  return {
    by: o.by,
    arrives: o.arrives,
    supplierId: o.supplierId,
    supplier: supplier?.name ?? null,
    lines: o.lines.map((l) => {
      const lot = at.desk.lots.find((x) => x.id === l.lotId);
      return {
        lotId: l.lotId,
        word: at.lotWord(l.lotId),
        name: lot?.name ?? "",
        bags: l.bags,
        bagLb: lot?.bagLb ?? 0,
        pounds: l.pounds,
        cents: l.cents,
      };
    }),
    cents: o.cents,
  };
}

/** The last roast day of a coffee before its green runs out. */
function lastRoastOf(
  coffeeIds: readonly string[],
  endsOn: PlainDate,
  roasts: Awaited<ReturnType<OpenNumbers["tx"]["numbers"]["roastsAhead"]>>,
): PlainDate | null {
  const days = roasts
    .filter((r) => r.on < endsOn && r.coffees.some((c) => coffeeIds.includes(c.coffeeId)))
    .map((r) => r.on);
  return days.at(-1) ?? null;
}

/** Ten weeks on one page: bags, green, the bank, and the days that are fixed (Web 16.1). */
export async function aheadPage(at: OpenNumbers) {
  const { book, desk, today, shop } = at;
  const outlook = at.outlook();
  const bank = await at.bank();
  const tax = await at.salesTax();
  const income = at.incomeTax();
  const orders = at.orders();
  const floor = desk.setting.cashFloor;
  const mondays = Array.from({ length: PLAN_WEEKS }, (_, i) => addDays(mondayOf(today), 7 * i));
  const ending = at.lotPlans().filter((l) => l.isLast && l.runsOutOn !== null && l.runsOutOn <= at.until);

  type Item = {
    on: PlainDate;
    kind: "green" | "tax" | "cash" | "roasting";
    what: "order" | "ends" | "sales_tax" | "income_tax" | "lowest" | "event" | "cost";
    name: string;
    supplier: string | null;
    cents: Cents | null;
    bags: number | null;
    lotId: string | null;
    eventId: string | null;
    isSure: boolean;
  };
  const item = (i: Pick<Item, "on" | "kind" | "what" | "name"> & Partial<Item>): Item => ({
    supplier: null,
    cents: null,
    bags: null,
    lotId: null,
    eventId: null,
    isSure: true,
    ...i,
  });
  const names = (o: GreenOrder) => o.lines.map((l) => at.lotWord(l.lotId));
  const seen = new Set<string>();
  const agenda: Item[] = [
    ...orders.flatMap((o) => {
      // Only the next order of each lot stands in the list. The one after it is far away and will change.
      const key = o.lines.map((l) => l.lotId).join(" ");
      const isNew = o.lines.some((l) => !seen.has(l.lotId));
      for (const l of o.lines) seen.add(l.lotId);
      return isNew && key
        ? [
            item({
              on: o.by,
              kind: "green",
              what: "order",
              name: names(o).join(" and "),
              supplier: desk.suppliers.find((s) => s.id === o.supplierId)?.name ?? null,
              cents: o.cents,
              bags: o.lines.length === 1 ? (o.lines[0]?.bags ?? null) : null,
              lotId: o.lines[0]?.lotId ?? null,
              isSure: false,
            }),
          ]
        : [];
    }),
    ...ending.map((l) =>
      item({
        on: l.runsOutOn as PlainDate,
        kind: "green",
        what: "ends",
        name: at.lotWord(l.lotId),
        lotId: l.lotId,
      }),
    ),
    ...(tax && !tax.filed && tax.dueOn >= today && tax.dueOn <= at.until
      ? [item({ on: tax.dueOn, kind: "tax", what: "sales_tax", name: "Sales tax", cents: tax.sheet.toPay })]
      : []),
    ...(income && income.dueOn >= today && income.dueOn <= at.until
      ? [
          item({
            on: income.dueOn,
            kind: "tax",
            what: "income_tax",
            name: "Income tax",
            cents: income.needed,
            isSure: false,
          }),
        ]
      : []),
    ...(bank && bank.plan.lowest.balance < floor
      ? [
          item({
            on: bank.plan.lowest.on,
            kind: "cash",
            what: "lowest",
            name:
              bank.items
                .filter((x) => x.on === bank.plan.lowest.on && x.cents < 0)
                .sort((a, b) => a.cents - b.cents)[0]?.label ?? "",
            cents: bank.plan.lowest.balance,
          }),
        ]
      : []),
    ...desk.events.flatMap((e) => {
      const monday = mondays.find((d) => eventIn(e, d) > 0);
      if (!monday) return [];
      const on = e.from >= monday ? e.from : monday;
      return [item({ on, kind: "roasting", what: "event", name: e.name, bags: e.extraBags, eventId: e.id })];
    }),
  ].sort((a, b) => (a.on < b.on ? -1 : a.on > b.on ? 1 : 0));

  const fixed: Item[] = [
    ...agenda.filter((i) => i.what === "sales_tax" || i.what === "income_tax"),
    // Rent, and whatever else takes as much as it at once.
    ...desk.regular
      .filter((r) => isShopCost(r.category) && r.every !== "week")
      .flatMap((r) => {
        const { amount } = regularNow(desk, r);
        if (amount < 100_000) return [];
        const days: PlainDate[] = [];
        for (let on = nextDue(r, today); on !== null && on <= at.until; on = nextDue(r, addDays(on, 1)))
          days.push(on);
        return days.map((on) => item({ on, kind: "cash", what: "cost", name: r.name, cents: amount }));
      }),
  ].sort((a, b) => (a.on < b.on ? -1 : 1));

  const soon = agenda.filter((i) => i.what === "order" && daysBetween(today, i.on) <= 7);
  const first = orders[0] ?? null;
  const lot = first ? at.lots.find((l) => l.id === first.lines[0]?.lotId) : undefined;
  return {
    from: mondayOf(today),
    until: at.until,
    title: aheadTitle(
      soon[0] ? { count: soon.length, on: soon[soon.length - 1]?.on ?? soon[0].on } : null,
      bank ? tightWeeks(bank.plan, mondays, floor) : 0,
      today,
    ),
    weeks: mondays.map((monday, i) => ({
      monday,
      bags: outlook?.points[i]?.expected ?? null,
      low: outlook?.points[i]?.low ?? null,
      high: outlook?.points[i]?.high ?? null,
      more: desk.events.some((e) => e.extraBags > 0 && eventIn(e, monday) > 0),
      lowest: bank ? lowestIn(bank.plan, monday) : null,
    })),
    floor,
    orders: orders.map((o) => orderRow(at, o)),
    fixed,
    agenda,
    needsWeeks: outlook === null,
    needsBalance: bank === null,
    needsCount: at.lotPlans().length === 0,
    decide: {
      order:
        first && lot && first.lines.length > 0
          ? {
              ...orderRow(at, first),
              runsOutOn: at.lotPlans().find((l) => l.lotId === lot.id)?.runsOutOn ?? null,
              thenUntil: lastsWith(book, at.plan, lot, first.lines[0]?.bags ?? 0),
            }
          : null,
      easier: bank?.easier
        ? {
            what: bank.easier.order.what.replace(/ \d+ bags?.*$/, ""),
            paidOn: bank.easier.paidOn,
            lowestNow: bank.plan.lowest.balance,
            lowestThen: bank.easier.plan.lowest.balance,
            on: bank.plan.lowest.on,
          }
        : null,
    },
    town: shop.town,
  };
}
const tightWeeks = (
  plan: NonNullable<Awaited<ReturnType<OpenNumbers["bank"]>>>["plan"],
  mondays: readonly PlainDate[],
  floor: Cents,
): number => {
  // Two tight days of one weekend are one thing to think about.
  const under = plan.days.filter((d) => d.balance < floor).map((d) => d.on);
  if (under.length === 0) return 0;
  let groups = 1;
  for (let i = 1; i < under.length; i++) {
    if (daysBetween(under[i - 1] as PlainDate, under[i] as PlainDate) > 10) groups++;
  }
  return Math.min(groups, mondays.length);
};

/** How much to roast, and how far to trust it (Web 16.2). */
export async function roastingPage(at: OpenNumbers) {
  const { book, desk, shop, today } = at;
  const outlook = at.outlook();
  if (!outlook) {
    return {
      ready: false as const,
      weeks: book.weeks(8).filter((w) => w.missing.length === 0).length,
      events: desk.events.map(eventRow(at)),
    };
  }
  const next = outlook.points[1] ?? outlook.points[0];
  const history = outlook.history.slice(-13);
  const roasts = await at.tx.numbers.roastsAhead(shop.id, addDays(today, 1));
  const day = roasts[0] ?? null;
  const times = (coffeeId: string): number =>
    Math.max(
      1,
      new Set(
        roasts
          .filter((r) => daysBetween(today, r.on) <= 14 && r.coffees.some((c) => c.coffeeId === coffeeId))
          .map((r) => weekday(r.on)),
      ).size,
    );
  const usual = book.completeWeeks(8);
  const rows = (day?.coffees ?? []).flatMap((c) => {
    const coffee = book.coffee(c.coffeeId);
    if (!coffee || coffee.parts.length > 0) return [];
    const ordered = (c.here + c.website + c.wholesale) / GRAMS_PER_LB;
    // What a week of it takes, shared by the days on which it is roasted.
    const aWeek =
      usual.reduce((n, w) => n + (w.coffees.find((x) => x.coffeeId === c.coffeeId)?.roastedLb ?? 0), 0) /
      Math.max(1, usual.length);
    const monday = mondayOf(day?.on ?? today);
    const i = outlook.mondays.indexOf(monday);
    const more =
      usual.length > 0
        ? (outlook.points[i]?.expected ?? next?.expected ?? 0) / Math.max(1, averageBags(usual))
        : 1;
    const expected = (aWeek * more) / times(c.coffeeId);
    const shelf = c.shelf > 0 ? c.shelf / GRAMS_PER_LB : Math.max(0, expected - ordered);
    const roasted = Math.round((ordered + shelf) * 4) / 4;
    const green = greenLbFor(roasted * GRAMS_PER_LB, coffee.lossBps);
    const b = shop.machine ? batchesFor(green, shop.machine.largestLb, shop.machine.smallestLb) : null;
    return roasted <= 0
      ? []
      : [
          {
            coffeeId: c.coffeeId,
            name: coffee.name,
            orderedLb: ordered,
            shelfLb: Math.max(0, roasted - ordered),
            roastedLb: roasted,
            greenLb: green,
            batches: b?.count ?? null,
            batchLb: b?.eachLb ?? null,
          },
        ];
  });
  const bump = at.desk.events.find((e) => outlook.mondays.some((d) => eventIn(e, d) > 0 && e.extraBags > 0));
  return {
    ready: true as const,
    title: expectTitle(next?.expected ?? 0),
    next: next ?? { expected: 0, low: 0, high: 0 },
    sold: history.map((h) => ({ monday: h.monday, bags: h.bags })),
    points: outlook.points.slice(0, 8).map((p, i) => ({ monday: outlook.mondays[i] ?? today, ...p })),
    missPercent: outlook.weeksTested >= 8 ? outlook.missPct : null,
    weeksTested: outlook.weeksTested,
    hasSeason: outlook.hasSeason,
    hasWholesale: book.sellsAt("wholesale"),
    bump: bump
      ? { name: bump.name, monday: outlook.mondays.find((d) => eventIn(bump, d) > 0) ?? null }
      : null,
    day:
      day && rows.length > 0 ? { on: day.on, rows, pounds: rows.reduce((n, r) => n + r.roastedLb, 0) } : null,
    events: desk.events
      .filter((e) => (e.until ?? (e.again === "once" ? e.from : today)) >= today)
      .map(eventRow(at)),
  };
}
const averageBags = (weeks: readonly { readonly retailBags: number }[]): number =>
  weeks.reduce((n, w) => n + w.retailBags, 0) / Math.max(1, weeks.length);
const eventRow = (at: OpenNumbers) => (e: PlanEvent) => ({
  id: e.id,
  name: e.name,
  from: e.from,
  until: e.until,
  again: e.again,
  extraBags: e.extraBags,
  coffeeId: e.coffeeId,
  coffee: e.coffeeId === null ? null : at.coffeeWord(e.coffeeId),
});

/** "This changes three things": what an event does to the roast, the green and the bank (Web 16.3). */
export async function eventEffect(at: OpenNumbers, e: Omit<PlanEvent, "id" | "name">) {
  const { book, shop, today } = at;
  if (e.extraBags === 0) return null;
  const monday = mondayOf(e.from);
  const roastedLb = e.extraBags * SMALL_BAG_LB;
  const usual = book.completeWeeks(8);
  const all = usual.reduce((n, w) => n + w.coffees.reduce((a, c) => a + c.bags, 0), 0);
  const parts =
    e.coffeeId !== null
      ? [{ id: e.coffeeId, share: 1 }]
      : book.facts.coffees.flatMap((c) => {
          const bags = usual.reduce((n, w) => n + (w.coffees.find((x) => x.coffeeId === c.id)?.bags ?? 0), 0);
          return bags > 0 && all > 0 ? [{ id: c.id, share: bags / all }] : [];
        });
  const lotNeed = new Map<string, number>();
  let greenLb = 0;
  for (const p of parts) {
    const coffee = book.coffee(p.id);
    if (!coffee) continue;
    const green = greenLbFor(roastedLb * p.share * GRAMS_PER_LB, coffee.lossBps);
    greenLb += green;
    for (const m of coffee.madeOf) {
      lotNeed.set(m.lotId, (lotNeed.get(m.lotId) ?? 0) + (green * m.shareBps) / 10_000);
    }
  }
  // Enough is what is left after the usual weeks until then. An order that is due anyway will be a little larger.
  const weeks = Math.max(1, Math.round(daysBetween(mondayOf(today), monday) / 7) + 1);
  const short = [...lotNeed].flatMap(([lotId, need]) => {
    const have = book.onHand(lotId, today);
    const use = greenAhead(book, at.plan, lotId, weeks);
    if (have === null || use === null) return [];
    return have - use.reduce((a, b) => a + b, 0) >= need ? [] : [at.lotWord(lotId)];
  });
  const roasts = (await at.tx.numbers.roastsAhead(shop.id, today)).filter(
    (r) =>
      r.on <= e.from &&
      r.on >= addDays(e.from, -6) &&
      (e.coffeeId === null || r.coffees.some((c) => c.coffeeId === e.coffeeId)),
  );
  const bags = usual.reduce((n, w) => n + w.retailBags, 0);
  const sales = usual.reduce(
    (n, w) => n + w.places.reduce((a, p) => a + (p.place === "wholesale" ? 0 : p.sales - p.fees), 0),
    0,
  );
  return {
    roastedLb: Math.round(roastedLb * 2) / 2,
    greenLb: Math.round(greenLb),
    roastOn: roasts.map((r) => r.on),
    /** Green of which there is not enough. Empty: there is. */
    short,
    knowsGreen: [...lotNeed.keys()].some((id) => book.onHand(id, today) !== null),
    bankCents: bags > 0 ? cents(Math.round((sales / bags) * e.extraBags)) : null,
    bankBy: addDays(e.from, 3),
  };
}

/** How long the green lasts, and what to order next (Web 16.4). */
export async function greenPage(at: OpenNumbers) {
  const { book, desk, shop, today } = at;
  const plans = at.lotPlans();
  const rows = plans.map((l) => lotRow(at, l));
  const buyable = plans.filter((l) => !l.isLast);
  const roasts = plans.some((l) => l.isLast) ? await at.tx.numbers.roastsAhead(shop.id, today) : [];
  const seen = new Set<string>();
  const first = rows.find((r) => !r.isLast && r.runsOutOn !== null);
  const onItsWay = desk.bought.filter((b) => b.arrivedOn === null);
  return {
    title:
      buyable.length === 0
        ? "Green coffee"
        : greenTitle(
            buyable.map((l) => ({ name: at.lotWord(l.lotId), plan: l })),
            today,
          ),
    hasLots: desk.lots.some((l) => !l.closed),
    counted: rows.length > 0,
    canPlan: at.outlook() !== null,
    lots: rows,
    /** Lots that nobody has bought or counted yet. */
    unknown: desk.lots
      .filter((l) => !l.closed && !rows.some((r) => r.id === l.id))
      .map((l) => ({ id: l.id, name: l.name })),
    pounds: rows.reduce((n, r) => n + r.onHandLb, 0),
    worth: cents(rows.reduce((n, r) => n + Math.round(r.worth / 100) * 100, 0)),
    firstToRunOut: first?.word ?? null,
    safetyDays: Math.max(0, ...at.lots.map((l) => l.safetyDays)),
    orders: at
      .orders()
      .filter((o) => {
        const isNew = o.lines.some((l) => !seen.has(l.lotId));
        for (const l of o.lines) seen.add(l.lotId);
        return isNew;
      })
      .map((o) => orderRow(at, o)),
    /** Here, and nobody has said what it cost. Each number that needs it waits for that. */
    withoutPrice: desk.bought
      .filter((b) => b.needsPrice === true && b.arrivedOn !== null)
      .map((b) => ({
        id: b.id,
        lotId: b.lotId,
        word: at.lotWord(b.lotId),
        pounds: b.pounds,
        arrivedOn: b.arrivedOn as PlainDate,
        saidBy: b.saidBy,
      })),
    waiting: onItsWay.map((b) => ({
      id: b.id,
      lotId: b.lotId,
      word: at.lotWord(b.lotId),
      pounds: b.pounds,
      expectedOn: b.expectedOn,
      late: b.expectedOn !== null && b.expectedOn < today,
    })),
    ending: plans.flatMap((l) => {
      if (!l.isLast || l.runsOutOn === null) return [];
      const coffees = book.facts.coffees.filter((c) => c.onSale && c.madeOf.some((m) => m.lotId === l.lotId));
      const onPage = shop.page.filter((p) => coffees.some((c) => c.id === p.id));
      const last = lastRoastOf(
        coffees.map((c) => c.id),
        l.runsOutOn,
        roasts,
      );
      return [
        {
          lotId: l.lotId,
          word: at.lotWord(l.lotId),
          onHandLb: Math.round(l.onHandLb),
          aWeekLb: Math.round(l.aWeekLb),
          endsOn: l.runsOutOn,
          lastRoast: last,
          coffees: onPage
            .filter((p) => p.until === null || p.until > (l.runsOutOn as PlainDate))
            .map((p) => ({ id: p.id, name: p.name, pageSays: p.until })),
        },
      ];
    }),
  };
}

/** One order to one importer, with the text for the email (Web 16.5). `bags`: what somebody chose on the page. */
export async function greenOrderPage(
  at: OpenNumbers,
  o: {
    readonly supplierId?: string | null;
    readonly lotId?: string | null;
    readonly bags?: Readonly<Record<string, number>>;
  },
) {
  const { book, desk, shop, today } = at;
  const planned = at
    .orders()
    .find((x) =>
      o.lotId ? x.lines.some((l) => l.lotId === o.lotId) : x.supplierId === (o.supplierId ?? null),
    );
  const lotIds = planned ? planned.lines.map((l) => l.lotId) : o.lotId ? [o.lotId] : [];
  if (lotIds.length === 0) throw new NotFound("order");
  const firstLot = desk.lots.find((l) => l.id === lotIds[0]);
  if (!firstLot) throw new NotFound("order");
  const supplier = desk.suppliers.find((s) => s.id === (planned?.supplierId ?? firstLot.supplierId)) ?? null;
  const terms = (id: string) => at.lots.find((l) => l.id === id);
  const lead = supplier?.leadDays ?? 14;
  const by = planned?.by ?? today;
  const lines = lotIds.flatMap((id) => {
    const lot = desk.lots.find((l) => l.id === id);
    const plan = at.lotPlans().find((l) => l.lotId === id);
    const t = terms(id);
    if (!lot || !t) return [];
    const suggested = planned?.lines.find((l) => l.lotId === id)?.bags ?? Math.max(1, plan?.bags ?? 1);
    const bags = Math.max(1, Math.min(60, Math.round(o.bags?.[id] ?? suggested)));
    const centsPerLb = lastPrice(book, id);
    const last = desk.bought.find((b) => b.lotId === id && b.arrivedOn !== null);
    return [
      {
        lotId: id,
        name: lot.name,
        word: at.lotWord(id),
        bags,
        suggested,
        bagLb: lot.bagLb,
        pounds: bags * lot.bagLb,
        centsPerLb,
        cents: cents(Math.round(bags * lot.bagLb * (centsPerLb ?? 0))),
        aWeekLb: Math.round(plan?.aWeekLb ?? 0),
        lastsUntil: lastsWith(book, at.plan, t, bags),
        oneLess: bags > 1 ? lastsWith(book, at.plan, t, bags - 1) : null,
        boughtOn: last?.arrivedOn ?? null,
        safetyDays: t.safetyDays,
      },
    ];
  });
  const total = cents(lines.reduce((n, l) => n + l.cents, 0));
  const arrives = addDays(by, lead);
  const bank = await at.bank();
  const change = total - (planned?.cents ?? 0);
  const owner = (await at.tx.numbers.readers(shop.id)).find((r) => r.role === "owner");
  const what = lines
    .map((l) => `${l.bags} ${l.bags === 1 ? "bag" : "bags"} (${Number(l.pounds.toFixed(1))} lb) of ${l.name}`)
    .join(" and ");
  const one = lines[0];
  const price =
    lines.length === 1 && one?.centsPerLb
      ? `, at $${(one.centsPerLb / 100).toFixed(2)} a pound delivered`
      : "";
  const lot =
    lines.length === 1 && one?.boughtOn
      ? `, the lot we bought in ${MONTHS[Number(one.boughtOn.slice(5, 7)) - 1]}`
      : "";
  const sender = [shop.name, shop.address].filter(Boolean).join(", ");
  return {
    title:
      lines.length === 1 && one
        ? `${sentence(numberWord(one.bags))} ${one.bags === 1 ? "bag" : "bags"} of ${one.word}`
        : `${lines.map((l) => l.word).join(" and ")} from ${supplier?.name ?? "your importer"}`,
    supplier: supplier && {
      id: supplier.id,
      name: supplier.name,
      email: supplier.email,
      leadDays: supplier.leadDays,
      payWhen: supplier.payWhen,
    },
    lines,
    cents: total,
    by,
    arrives,
    coverWeeks: COVER_WEEKS,
    /** The lowest day of the bank with this order in it. Null: nobody typed a balance. */
    bank: bank
      ? {
          lowestOn: bank.plan.lowest.on,
          lowest: cents(bank.plan.lowest.balance - (by <= bank.plan.lowest.on ? change : 0)),
          floor: desk.setting.cashFloor,
        }
      : null,
    mail: {
      subject: `Order from ${shop.name}`,
      text: `Hi${supplier?.contact ? ` ${supplier.contact}` : ""},\n\nwe would like ${what}${lot}${price}. Can it be here by ${WEEKDAYS[weekday(arrives)]}, ${SHORT[Number(arrives.slice(5, 7)) - 1]} ${Number(arrives.slice(8))}?\n\nThanks${owner ? `, ${owner.name.split(" ")[0]}` : ""}\n${sender}`,
    },
    isOrdered: desk.bought.some((b) => b.arrivedOn === null && lotIds.includes(b.lotId)),
  };
}
const MONTHS = "January February March April May June July August September October November December".split(
  " ",
);
const SHORT = MONTHS.map((m) => m.slice(0, 3));
const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;
const numberWord = (n: number): string =>
  ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"][n] ?? String(n);
const sentence = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);

/** One green coffee: what is there, what it cost, where it went (Web 16.6). */
export function lotPage(at: OpenNumbers, lotId: string) {
  const { book, desk, today } = at;
  const lot = desk.lots.find((l) => l.id === lotId);
  if (!lot) throw new NotFound("lot");
  const plan = at.lotPlans().find((l) => l.lotId === lotId) ?? null;
  const supplier = desk.suppliers.find((s) => s.id === lot.supplierId) ?? null;
  const bought = desk.bought.filter((b) => b.lotId === lotId && b.arrivedOn !== null);
  const counts = desk.counted.filter((c) => c.lotId === lotId);
  const last = bought[0] ?? null;
  const count = counts[0] ?? null;
  const price = book.greenPrice(lotId, today);
  const usual = book.completeWeeks(8);
  const used = book.facts.coffees.flatMap((c) => {
    const share = c.madeOf.find((m) => m.lotId === lotId)?.shareBps;
    if (!share || c.parts.length > 0) return [];
    const green =
      (averageOf(usual, (w) => (w.coffees.find((x) => x.coffeeId === c.id)?.greenLb ?? 0) * 1000) / 1000) *
      (share / 10_000);
    return [{ id: c.id, name: c.name, shareBps: share, green }];
  });
  // The page says at the top how much goes in a week from now on. The coffees share that number.
  const allGreen = used.reduce((n, c) => n + c.green, 0);
  const now = plan && allGreen > 0 ? plan.aWeekLb / allGreen : 1;
  const into = used.map(({ green, ...c }) => ({
    ...c,
    aWeekLb: Math.round(green * now),
    left: book.bagAt(c.id, { place: "counter" })?.left ?? null,
  }));
  // From the last time it was bought: that one, what was left before, what was roasted since, and the count.
  let trail = null;
  if (last?.arrivedOn) {
    const day = last.arrivedOn;
    const until = count && count.on >= day ? count.on : today;
    const before = book.onHand(lotId, addDays(day, -1)) ?? 0;
    const used = book.facts.coffees.reduce((n, c) => {
      const share = c.madeOf.find((m) => m.lotId === lotId)?.shareBps ?? 0;
      return share === 0 ? n : n + (book.greenUsed(c.id, addDays(day, -1), until) * share) / 10_000;
    }, 0);
    const batches = desk.batches.filter(
      (b) => b.on >= day && b.on <= until && into.some((c) => c.id === b.coffeeId),
    ).length;
    trail = {
      boughtOn: day,
      boughtLb: last.pounds,
      supplier: supplier?.name ?? null,
      bags: Math.round(last.pounds / lot.bagLb),
      beforeLb: Math.round(before),
      usedLb: Math.round(used),
      batches,
      countedOn: count && count.on >= day ? count.on : null,
      countedLb: count && count.on >= day ? count.pounds : null,
      booksLb: count && count.on >= day ? (count.books ?? null) : null,
      nowLb: Math.round(book.onHand(lotId, today) ?? 0),
    };
  }
  const prices = bought
    .filter((b) => b.centsPerLb > 0)
    .slice(0, 8)
    .reverse()
    .map((b) => ({ id: b.id, on: b.arrivedOn as PlainDate, pounds: b.pounds, centsPerLb: b.centsPerLb }));
  const main = into.find((c) => c.shareBps === 10_000) ?? into[0];
  const loss = main ? (book.coffee(main.id)?.lossBps ?? 1500) : 1500;
  const dearest = [...prices].reverse().find((p) => p.centsPerLb !== last?.centsPerLb) ?? null;
  return {
    id: lot.id,
    name: lot.name,
    word: at.lotWord(lot.id),
    code: lot.code,
    harvest: lot.harvest,
    supplier: supplier && { id: supplier.id, name: supplier.name },
    /** Everybody who sells to this shop, with their terms, for the form that changes them. */
    suppliers: desk.suppliers.map((s) => ({
      id: s.id,
      name: s.name,
      contact: s.contact,
      email: s.email,
      leadDays: s.leadDays,
      payWhen: s.payWhen,
    })),
    bagLb: lot.bagLb,
    safetyDays: lot.safetyDays,
    isLast: lot.isLast,
    closed: lot.closed,
    onHandLb: plan ? Math.round(plan.onHandLb) : null,
    countedOn: count?.on ?? null,
    aWeekLb: plan ? Math.round(plan.aWeekLb) : null,
    lastsUntil: plan?.runsOutOn ?? null,
    orderBy: lot.isLast ? null : (plan?.orderBy ?? null),
    centsPerLb: price,
    prices,
    /** What the last change of the price means for one small bag. */
    bagChange:
      dearest && last && main
        ? {
            coffee: main.name,
            month: monthOf(dearest.on),
            cents: cents(
              Math.round(
                (last.centsPerLb - dearest.centsPerLb) * greenLbFor(340.194, loss) * (main.shareBps / 10_000),
              ),
            ),
          }
        : null,
    trail,
    into,
  };
}

/** The shelf by the books, to count it (Web 16.7). */
export function countPage(at: OpenNumbers, seesBooks: boolean) {
  return {
    lots: at.desk.lots
      .filter((l) => !l.closed)
      .map((l) => ({
        id: l.id,
        name: l.name,
        // Staff may not read what was bought, so their sum would be wrong. Whoever counts without it counts better.
        booksLb: seesBooks ? roundLb(at.book.onHand(l.id, at.today)) : null,
        countedOn: at.desk.counted.find((c) => c.lotId === l.id)?.on ?? null,
      })),
  };
}
const roundLb = (n: number | null): number | null => (n === null ? null : Math.round(n));

/** For "Green arrived": what is known already, and what a new price does to a bag (Web 16.8). */
export function arrivedPage(at: OpenNumbers) {
  const { book, desk, today } = at;
  return {
    today,
    lots: desk.lots
      .filter((l) => !l.closed)
      .map((l) => {
        // Somebody has unloaded it already, and could not say what it cost. That one comes first.
        const waits =
          desk.bought.find((b) => b.lotId === l.id && b.needsPrice === true) ??
          desk.bought.find((b) => b.lotId === l.id && b.arrivedOn === null) ??
          null;
        const main = book.facts.coffees.find((c) => c.onSale && c.madeOf.some((m) => m.lotId === l.id));
        const share = main?.madeOf.find((m) => m.lotId === l.id)?.shareBps ?? 0;
        return {
          id: l.id,
          name: l.name,
          word: at.lotWord(l.id),
          supplierId: l.supplierId,
          bagLb: l.bagLb,
          code: l.code,
          centsPerLb: lastPrice(book, l.id),
          waits: waits && {
            id: waits.id,
            pounds: waits.pounds,
            // Zero: nobody has ever said what this one costs.
            centsPerLb: waits.centsPerLb === 0 ? null : waits.centsPerLb,
            expectedOn: waits.expectedOn,
            arrivedOn: waits.arrivedOn,
            saidBy: waits.arrivedOn === null ? null : waits.saidBy,
          },
          bag: main
            ? {
                coffee: at.coffeeWord(main.id),
                left: book.bagAt(main.id, { place: "counter" })?.left ?? null,
                /** Green for one small bag. A new price times this is what changes. */
                greenLb: greenLbFor(340.194, main.lossBps) * (share / 10_000),
              }
            : null,
        };
      }),
    suppliers: desk.suppliers.map((s) => ({ id: s.id, name: s.name })),
  };
}

/** Every batch: green in, roasted out (Web 16.9). */
export function logPage(at: OpenNumbers, coffeeId: string | null = null) {
  const { book, desk } = at;
  const known = book.facts.coffees
    .filter((c) => c.parts.length === 0)
    .map((c) => ({
      id: c.id,
      name: c.name,
      word: at.coffeeWord(c.id),
      batches: desk.batches.filter((b) => b.coffeeId === c.id).length,
    }))
    .filter((c) => c.batches > 0)
    .sort((a, b) => b.batches - a.batches);
  const id = coffeeId ?? known[0]?.id ?? null;
  const coffee = id === null ? null : book.coffee(id);
  if (coffeeId !== null && !coffee) throw new NotFound("coffee");
  const mine = desk.batches.filter((b) => b.coffeeId === id);
  const range = id === null ? null : at.usualLossOf(id);
  const last = mine.slice(0, 12).reverse();
  const odd = range ? last.filter((b) => isUnusual(b, range)) : [];
  const worst = [...odd].reverse().find((b) => range && lossOf(b) > range.highBps) ?? null;
  const small = coffee ? [...coffee.sizes].sort((a, b) => a.grams - b.grams)[0] : null;
  const short = worst && range ? worst.greenLb * (1 - range.usualBps / 10_000) - worst.roastedLb : 0;
  const names = new Map(book.facts.coffees.map((c) => [c.id, c.name]));
  return {
    coffees: known,
    coffee: coffee && { id: coffee.id, name: coffee.name, word: at.coffeeWord(coffee.id) },
    range: range && { lowBps: range.lowBps, highBps: range.highBps, usualBps: range.usualBps },
    needsBatches: Math.max(0, 6 - mine.length),
    dots: last.map((b) => ({
      id: b.id,
      on: b.on,
      greenLb: b.greenLb,
      roastedLb: b.roastedLb,
      lossBps: lossOf(b),
      odd: range ? isUnusual(b, range) : false,
    })),
    oddCount: odd.length,
    worst: worst && {
      id: worst.id,
      on: worst.on,
      note: worst.note,
      shortLb: Math.round(short * 10) / 10,
      bags: small ? Math.max(1, Math.round((short * GRAMS_PER_LB) / small.grams)) : 1,
      almostOne: small ? (short * GRAMS_PER_LB) / small.grams < 1.5 : true,
      cents: small ? cents(Math.round(((short * GRAMS_PER_LB) / small.grams) * small.price * 0.9)) : null,
    },
    batches: desk.batches.slice(0, 20).map((b) => ({
      id: b.id,
      on: b.on,
      at: b.at,
      coffee: names.get(b.coffeeId) ?? "",
      greenLb: b.greenLb,
      roastedLb: b.roastedLb,
      lossBps: lossOf(b),
      note: b.note,
      coffeeId: b.coffeeId,
      number: b.number,
      because: b.because,
      isCorrected: b.was !== null,
    })),
  };
}

/** One batch of the roast log (roasters 4.20). */
export function batchPage(at: OpenNumbers, id: string) {
  const b = at.desk.batches.find((x) => x.id === id);
  if (!b) throw new NotFound("batch");
  const range = at.usualLossOf(b.coffeeId);
  const lossBps = lossOf(b);
  return {
    id: b.id,
    coffeeId: b.coffeeId,
    coffee: at.book.coffee(b.coffeeId)?.name ?? "",
    number: b.number,
    on: b.on,
    at: b.at,
    greenLb: b.greenLb,
    roastedLb: b.roastedLb,
    lossBps,
    range: range && { usualBps: range.usualBps, lowBps: range.lowBps, highBps: range.highBps },
    tooMuch: range !== null && lossBps > range.highBps,
    note: b.note,
    because: b.because,
    by: b.by,
    was: b.was,
    isToday: b.on === at.today,
  };
}

/** What can be put on the scale today, with the number of the next batch (Web 16.10). */
export async function weighPage(at: OpenNumbers) {
  const { book, desk, shop, today } = at;
  const roasts = await at.tx.numbers.roastsAhead(shop.id, addDays(today, -6));
  const roast = roasts.find((r) => r.on === today) ?? [...roasts].reverse().find((r) => r.on < today) ?? null;
  const inRoast = new Map((roast?.coffees ?? []).map((c) => [c.coffeeId, c] as const));
  const coffees = book.facts.coffees.filter((c) => c.parts.length === 0 && (c.onSale || inRoast.has(c.id)));
  return {
    today,
    roast: roast && { id: roast.id, on: roast.on },
    coffees: coffees
      .map((c) => {
        const planned = inRoast.get(c.id);
        const grams = planned ? planned.here + planned.website + planned.wholesale + planned.shelf : 0;
        const of =
          shop.machine && grams > 0
            ? batchesFor(greenLbFor(grams, c.lossBps), shop.machine.largestLb, shop.machine.smallestLb).count
            : null;
        const done = desk.batches.filter((b) => b.coffeeId === c.id && b.on === (roast?.on ?? today)).length;
        const range = at.usualLossOf(c.id);
        return {
          id: c.id,
          name: c.name,
          inRoast: planned !== undefined,
          next: done + 1,
          of: of === null ? null : Math.max(of, done + 1),
          range: range && { lowBps: range.lowBps, highBps: range.highBps, usualBps: range.usualBps },
          usualBps: range?.usualBps ?? c.lossBps ?? LOSS_OF_LEVEL_BPS.medium,
        };
      })
      .sort((a, b) => Number(b.inRoast) - Number(a.inRoast)),
  };
}

/** Will the money be enough (Web 16.11)? */
export async function cashPage(at: OpenNumbers) {
  const { desk, today } = at;
  const bank = await at.bank();
  if (!bank || !desk.balance) return { ready: false as const, today, floor: desk.setting.cashFloor };
  const planOf = (b: { readonly plan: typeof bank.plan; readonly items: typeof bank.items }) => ({
    title: cashTitle(b.plan),
    days: b.plan.days.map((d) => ({ on: d.on, balance: d.balance })),
    lowest: { on: b.plan.lowest.on, balance: b.plan.lowest.balance },
    /** What falls on the lowest day, the largest first. */
    because: b.items
      .filter((i) => i.cents < 0 && i.on <= b.plan.lowest.on && i.on >= addDays(b.plan.lowest.on, -2))
      .sort((x, y) => x.cents - y.cents)
      .slice(0, 2)
      .map((i) => (i.kind === "green" ? "green" : i.label)),
    end: b.plan.end,
    items: b.items
      .filter((i) => i.on >= today)
      .map((i) => ({ on: i.on, label: i.label, cents: i.cents, sure: i.sure, kind: i.kind })),
  });
  return {
    ready: true as const,
    today,
    floor: desk.setting.cashFloor,
    balance: { on: desk.balance.on, cents: desk.balance.amount, by: desk.balance.by },
    isOld: daysBetween(desk.balance.on, today) > 13,
    until: at.until,
    weeks: Math.round(daysBetween(today, at.until) / 7),
    now: planOf(bank),
    easier: bank.easier
      ? {
          what: bank.easier.order.what.replace(/ \d+ bags?.*$/, ""),
          supplier: desk.suppliers.find((s) => s.id === bank.easier?.order.supplierId)?.name ?? null,
          paidOn: bank.easier.paidOn,
          plan: planOf(bank.easier),
        }
      : null,
  };
}

/** What last year looked like, and what to get ready for this one (Web 16.13). */
export async function seasonsPage(at: OpenNumbers) {
  const plan = at.season();
  if (!plan) {
    return { ready: false as const, months: at.book.monthsWithNumbers().length };
  }
  return {
    ready: true as const,
    title: seasonTitle(plan.months, plan.average),
    year: plan.year,
    months: plan.months.map((m) => ({ ...m })),
    average: Math.round(plan.average),
    summerPercent: plan.summerPercent,
    steps: plan.steps.map((s) => ({ ...s })),
    growthPercent: percent(growth(at.book)),
  };
}
const percent = (share: number | null): number | null => (share === null ? null : Math.round(share * 100));
