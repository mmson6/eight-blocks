import type { PlanEvent } from "../../business/outlook";
import { lastPrice } from "../../business/outlook";
import { isUnusual, LOSS_FROM_BATCHES, lossOf, usualLoss } from "../../business/roast-loss";
import { atLocal, localTime } from "../../shared/local-time";
import { type Cents, cents } from "../../shared/money";
import { addDays, addMonths, type PlainDate } from "../../shared/plain-date";
import { ChangedMeanwhile, NotFound, Refused } from "../../shared/refused";
import { changed } from "../orders/changed";
import { type Member, type TapTime, tappedAt } from "../orders/shop";
import { eventEffect } from "./ahead";
import type { BatchBecause, GreenBought, LotRow, SupplierRow } from "./desk";
import type { NumbersDeps, OpenNumbers } from "./open";
import { changing, newLot } from "./typing";

// Green coffee and the roaster: ordered, arrived, counted, weighed (Web 16.3 to 16.10).

export interface ArrivedTyped {
  /** What we wait for. Null: it came without an order that we know of. */
  readonly purchaseId: string | null;
  readonly lotId: string | null;
  /** A green coffee we do not know yet. */
  readonly name?: string;
  readonly supplierId: string | null;
  readonly supplierName?: string;
  readonly pounds: number;
  readonly centsPerLb: Cents;
  readonly delivery: Cents;
  readonly on: PlainDate;
  readonly code: string | null;
  readonly receiptId: string | null;
  /** Puts the payment on the list of costs, too. */
  readonly paid: boolean;
}
export type LotTyped = Pick<
  LotRow,
  "name" | "code" | "harvest" | "bagLb" | "safetyDays" | "isLast" | "closed"
> & {
  readonly supplier: (Omit<SupplierRow, "id"> & { readonly id: string | null }) | null;
};
export interface BatchTyped {
  readonly coffeeId: string;
  readonly roastId: string | null;
  readonly number: number;
  readonly greenLb: number;
  readonly roastedLb: number;
  readonly note: string | null;
}
export interface BatchChange {
  readonly greenLb?: number;
  readonly roastedLb?: number;
  readonly because?: BatchBecause | null;
  readonly note?: string;
}
/** What somebody says who unloads a delivery. What it cost is a matter of whoever pays for it. */
export interface GreenHere {
  readonly purchaseId: string | null;
  readonly lotId: string | null;
  /** A green coffee we do not know yet. */
  readonly name: string | null;
  readonly pounds: number;
}

type Weights = Pick<BatchTyped, "greenLb" | "roastedLb">;
/** There are two weights for one batch, and only the shop knows which one is right. So its list names both (roasters, rule 34). */
const bothOf = (was: Weights, is: Weights): Readonly<Record<string, string>> => ({
  ...(was.greenLb === is.greenLb ? {} : { inWas: String(was.greenLb), inIs: String(is.greenLb) }),
  ...(was.roastedLb === is.roastedLb ? {} : { outWas: String(was.roastedLb), outIs: String(is.roastedLb) }),
});

/** Six batches of their own say more than a table. What somebody typed stays. */
export async function learnLosses({ tx, book, desk, now, shop }: OpenNumbers): Promise<void> {
  for (const c of book.facts.coffees) {
    if (c.lossFrom === "typed") continue;
    const range = usualLoss(
      desk.batches.filter((b) => b.coffeeId === c.id && !b.gotAway).slice(0, LOSS_FROM_BATCHES),
    );
    if (range && range.usualBps !== c.lossBps) {
      await tx.numbers.loss(shop.id, c.id, range.usualBps, "weighed", now);
    }
  }
}

export function makeNumbersGreen(deps: NumbersDeps) {
  const change = changing(deps);

  /** The importer they named: known, or new. */
  const supplierFor = async (at: OpenNumbers, m: Member, id: string | null, name: string | undefined) => {
    if (id) {
      if (!at.desk.suppliers.some((s) => s.id === id)) throw new NotFound("supplier");
      return id;
    }
    const typed = name?.trim();
    if (!typed) return null;
    const known = at.desk.suppliers.find((s) => s.name.toLowerCase() === typed.toLowerCase());
    if (known) return known.id;
    return at.tx.numbers.saveSupplier(
      m.shopId,
      { id: null, name: typed, contact: null, email: null, leadDays: 14, payWhen: "on_order" },
      at.now,
    );
  };

  return {
    /** "I ordered it". From now on it counts as on its way, in the plan for the shelf and for the bank (Web 16.5). */
    ordered: (
      m: Member,
      o: {
        readonly lines: readonly { readonly lotId: string; readonly bags: number }[];
        readonly arrives: PlainDate;
      },
    ): Promise<void> =>
      change(m, async (at) => {
        const { tx, book, desk, today, now } = at;
        if (o.arrives < today || o.arrives > addDays(today, 180) || o.lines.length === 0)
          throw new Refused("invalid_request", { field: "arrives" });
        for (const l of o.lines) {
          const lot = desk.lots.find((x) => x.id === l.lotId);
          if (!lot) throw new NotFound("lot");
          // The same button pressed twice, or by both owners.
          if (desk.bought.some((b) => b.lotId === l.lotId && b.arrivedOn === null && b.orderedOn === today))
            throw new ChangedMeanwhile("order");
          const price = lastPrice(book, l.lotId);
          if (price === null) throw new Refused("invalid_request", { field: "price", lotId: l.lotId });
          await tx.numbers.buy(
            m.shopId,
            {
              id: null,
              lotId: l.lotId,
              pounds: l.bags * lot.bagLb,
              centsPerLb: price,
              orderedOn: today,
              expectedOn: o.arrives,
              arrivedOn: null,
              receiptId: null,
            },
            m.userId,
            now,
          );
        }
        const first = desk.lots.find((x) => x.id === o.lines[0]?.lotId);
        await tx.numbers.answerStep(
          m.shopId,
          {
            kind: "order_green",
            about: first?.supplierId ?? first?.id ?? "",
            week: book.lastWeek,
            due: null,
          },
          { as: "done", showAgainOn: null },
          now,
        );
      }),

    /** It never came, or was called off. */
    notComing: (m: Member, purchaseId: string): Promise<void> =>
      change(m, async ({ tx, desk }) => {
        const row = desk.bought.find((b) => b.id === purchaseId && b.arrivedOn === null);
        if (!row) throw new NotFound("order");
        await tx.numbers.forgetPurchase(m.shopId, purchaseId);
      }),

    /**
     * Green stands in the shop (Web 16.8). The delivery is a part of the price of each pound. Answers with what a bag
     * leaves now, because a new price is a new number on the price pages.
     */
    arrived: (m: Member, a: ArrivedTyped): Promise<{ readonly lotId: string; readonly centsPerLb: Cents }> =>
      change(m, async (at) => {
        const { tx, desk, today, now } = at;
        if (a.on > today || a.on < addMonths(today, -24))
          throw new Refused("invalid_request", { field: "on" });
        // Somebody else may have unloaded it already. Then only the price is missing.
        const isMissing = (b: GreenBought) => b.arrivedOn === null || b.needsPrice === true;
        const waits = a.purchaseId
          ? desk.bought.find((b) => b.id === a.purchaseId && isMissing(b))
          : desk.bought.find((b) => b.lotId === a.lotId && a.lotId !== null && isMissing(b));
        if (a.purchaseId && !waits) throw new ChangedMeanwhile("order");
        const supplierId = await supplierFor(at, m, a.supplierId, a.supplierName);
        const known = desk.lots.find((l) => l.id === (waits?.lotId ?? a.lotId));
        if (a.lotId && !known) throw new NotFound("lot");
        let lotId = known?.id;
        if (!known) {
          const name = a.name?.trim();
          if (!name) throw new Refused("invalid_request", { field: "name" });
          lotId = await tx.numbers.saveLot(m.shopId, { ...newLot(name), supplierId, code: a.code }, now);
        } else if (a.code !== known.code || (supplierId !== null && supplierId !== known.supplierId)) {
          await tx.numbers.saveLot(
            m.shopId,
            {
              ...known,
              code: a.code ?? known.code,
              supplierId: supplierId ?? known.supplierId,
              closed: false,
            },
            now,
          );
        }
        const centsPerLb = cents(Math.round((a.pounds * a.centsPerLb + a.delivery) / a.pounds));
        await tx.numbers.buy(
          m.shopId,
          {
            id: waits?.id ?? null,
            lotId: lotId as string,
            pounds: a.pounds,
            centsPerLb,
            orderedOn: waits?.orderedOn ?? null,
            expectedOn: waits?.expectedOn ?? null,
            arrivedOn: a.on,
            receiptId: a.receiptId,
          },
          m.userId,
          now,
        );
        if (a.receiptId) await tx.numbers.useReceipt(m.shopId, a.receiptId, "used");
        if (a.paid) {
          const supplier =
            desk.suppliers.find((s) => s.id === (supplierId ?? known?.supplierId))?.name ?? a.supplierName;
          await tx.numbers.saveExpense(
            m.shopId,
            {
              id: null,
              paidOn: a.on,
              paidTo: supplier?.trim() || "Importer",
              category: "green",
              amount: cents(Math.round(a.pounds * a.centsPerLb + a.delivery)),
              note: `${known?.name ?? a.name ?? ""}, ${Number(a.pounds.toFixed(1))} lb`,
              lastsYears: null,
              regularId: null,
              receiptId: a.receiptId,
            },
            m.userId,
            now,
          );
        }
        return { lotId: lotId as string, centsPerLb };
      }),

    /** "They are here", from whoever unloads it (roasters 5.12). The owner hears that the price is missing. */
    isHere: (m: Member, g: GreenHere, when: TapTime = {}): Promise<{ readonly purchaseId: string }> =>
      change(m, async ({ tx, shop, now }) => {
        const on = localTime(tappedAt(now, when), shop.timeZone).day;
        const name = g.name?.trim() || null;
        if (!g.purchaseId && !g.lotId && !name) throw new Refused("invalid_request", { field: "name" });
        const here = await tx.numbers.greenIsHere(m.shopId, { ...g, name, on }, m.userId, now);
        // Two people unloaded it together. That is what both wanted.
        if (!here) throw new ChangedMeanwhile("order");
        await changed(tx, m, null, "green_arrived", {
          purchaseId: here.id,
          coffee: here.name,
          page: "/ahead/green/arrived",
        });
        return { purchaseId: here.id };
      }),

    /** A delivery was typed wrong: the weight, or what it cost. */
    correctArrived: (
      m: Member,
      id: string,
      a: { readonly pounds: number; readonly centsPerLb: Cents; readonly delivery: Cents },
    ): Promise<{ readonly centsPerLb: Cents }> =>
      change(m, async ({ tx, desk, now }) => {
        const row = desk.bought.find((b) => b.id === id && b.arrivedOn !== null);
        if (!row) throw new NotFound("order");
        const centsPerLb = cents(Math.round((a.pounds * a.centsPerLb + a.delivery) / a.pounds));
        await tx.numbers.buy(
          m.shopId,
          { ...row, pounds: a.pounds, centsPerLb, receiptId: null, corrected: true },
          m.userId,
          now,
        );
        return { centsPerLb };
      }),

    /** After this every plan is right again (Web 16.7). Staff count, too. */
    count: (
      m: Member,
      counts: readonly { readonly lotId: string; readonly pounds: number }[],
      when: TapTime = {},
    ): Promise<void> =>
      change(m, async ({ tx, desk, book, today, now }) => {
        for (const c of counts) if (!desk.lots.some((l) => l.id === c.lotId)) throw new NotFound("lot");
        await tx.numbers.count(
          m.shopId,
          counts.map((c) => {
            // Staff do not see what was bought, so for them there is nothing to compare with.
            const books = desk.bought.length === 0 ? null : book.onHand(c.lotId, today);
            return { ...c, books: books === null ? null : Math.round(books * 10) / 10 };
          }),
          m.userId,
          tappedAt(now, when),
        );
      }),

    /** The size of its bags, the days to spare, "there is no more of it", and who sells it (Web 16.6). */
    saveLot: (m: Member, lotId: string, t: LotTyped): Promise<void> =>
      change(m, async (at) => {
        const { tx, desk, now } = at;
        const old = desk.lots.find((l) => l.id === lotId);
        if (!old) throw new NotFound("lot");
        let supplierId = old.supplierId;
        if (t.supplier === null) supplierId = null;
        else {
          const name = t.supplier.name.trim();
          const same = desk.suppliers.find((s) => s.name.toLowerCase() === name.toLowerCase());
          supplierId = await tx.numbers.saveSupplier(
            m.shopId,
            { ...t.supplier, name, id: t.supplier.id ?? same?.id ?? null },
            now,
          );
        }
        const { supplier: _, ...lot } = t;
        await tx.numbers.saveLot(m.shopId, { ...lot, id: lotId, supplierId }, now);
      }),

    /** Green in, roasted out (Web 16.10). Says at once when it lost more than this coffee usually does. */
    weigh: (
      m: Member,
      b: BatchTyped,
      when: TapTime = {},
    ): Promise<{ readonly id: string; readonly lossBps: number; readonly tooMuch: boolean }> =>
      change(m, async (at) => {
        const { tx, book, shop, now } = at;
        const tapped = tappedAt(now, when);
        const coffee = book.coffee(b.coffeeId);
        if (!coffee || coffee.parts.length > 0) throw new NotFound("coffee");
        if (b.roastedLb > b.greenLb) throw new Refused("invalid_request", { field: "roastedLb" });
        const range = at.usualLossOf(b.coffeeId);
        const id = await tx.numbers.addBatch(
          m.shopId,
          { ...b, note: b.note?.trim() || null, at: tapped, externalId: null },
          m.userId,
          now,
        );
        const lossBps = lossOf(b);
        if (!id) {
          const place = b.roastId && { roastId: b.roastId, coffeeId: b.coffeeId, number: b.number };
          const other = place ? await tx.numbers.batchIn(m.shopId, place) : null;
          // On the page somebody sees that it is weighed already. From a device that had no signal, the later weight counts.
          if (!other || when.ago === undefined) throw new ChangedMeanwhile("batch");
          if (other.greenLb !== b.greenLb || other.roastedLb !== b.roastedLb) {
            const { greenLb, roastedLb } = b;
            await tx.numbers.correctBatch(m.shopId, other.id, { greenLb, roastedLb }, m.userId, now);
            await changed(tx, m, null, "weight", {
              coffee: coffee.name,
              n: String(b.number),
              page: "/roasts/log",
              ...bothOf(other, b),
            });
          }
          return { id: other.id, lossBps, tooMuch: false };
        }
        // Both weights are there, so it is not in the roaster any more.
        if (b.roastId)
          await tx.hands.takeOut(m.shopId, { roastId: b.roastId, productId: b.coffeeId, number: b.number });
        const tooMuch = range !== null && isUnusual(b, range) && lossBps > range.highBps;
        // In the same hour, while the beans are still in the tray (5.63). The message names the batch and no number.
        if (tooMuch) {
          await tx.outbox.add({
            kind: "email",
            email: "batch_lost",
            about: { shopId: shop.id, batchId: id, by: m.userId },
          });
        }
        return { id, lossBps, tooMuch };
      }),
    noteBatch: (m: Member, id: string, note: string): Promise<void> =>
      change(m, ({ tx }) => tx.numbers.noteBatch(m.shopId, id, note.trim())),
    /**
     * "Weigh it again", "Darker on purpose", "It got away from us" (roasters 4.5, 4.20). Whoever works there can do it until the evening. After
     * that only whoever leads the shop, because the numbers of the day are done.
     */
    changeBatch: (
      m: Member,
      id: string,
      to: BatchChange,
      o: { readonly leads: boolean },
    ): Promise<{ readonly lossBps: number; readonly tooMuch: boolean }> =>
      change(m, async (at) => {
        const { tx, book, desk, today, now } = at;
        const b = desk.batches.find((x) => x.id === id);
        if (!b) throw new NotFound("batch");
        const isWeight = to.greenLb !== undefined || to.roastedLb !== undefined;
        if (isWeight && b.on !== today && !o.leads) throw new Refused("too_late", { why: "next_day" });
        const next = { greenLb: to.greenLb ?? b.greenLb, roastedLb: to.roastedLb ?? b.roastedLb };
        if (next.roastedLb > next.greenLb) throw new Refused("invalid_request", { field: "roastedLb" });
        const note = to.note?.trim();
        await tx.numbers.correctBatch(
          m.shopId,
          id,
          {
            ...(isWeight ? next : {}),
            ...(to.because === undefined ? {} : { because: to.because }),
            ...(note === undefined ? {} : { note }),
          },
          m.userId,
          now,
        );
        const about = {
          coffee: book.coffee(b.coffeeId)?.name ?? "",
          n: String(b.number),
          page: "/roasts/log",
        };
        if (to.because === "got_away") await changed(tx, m, null, "got_away", about);
        else if (isWeight) await changed(tx, m, null, "weight", { ...about, ...bothOf(b, next) });
        const range = at.usualLossOf(b.coffeeId);
        const lossBps = lossOf(next);
        return { lossBps, tooMuch: range !== null && isUnusual(next, range) && lossBps > range.highBps };
      }),

    /** Something only the shop knows: a market, a holiday, a new café (Web 16.3). */
    saveEvent: (
      m: Member,
      e: Omit<PlanEvent, "id"> & { readonly id: string | null },
    ): Promise<{ readonly id: string }> =>
      change(m, async ({ tx, book, today, now }) => {
        if (
          (e.until !== null && e.until < e.from) ||
          e.from < addMonths(today, -24) ||
          e.from > addMonths(today, 24)
        )
          throw new Refused("invalid_request", { field: "from" });
        if (e.coffeeId !== null && !book.coffee(e.coffeeId)) throw new NotFound("coffee");
        return { id: await tx.numbers.saveEvent(m.shopId, { ...e, name: e.name.trim() }, m.userId, now) };
      }),
    deleteEvent: (m: Member, id: string): Promise<void> =>
      change(m, ({ tx }) => tx.numbers.forgetEvent(m.shopId, id)),
    /** "This changes three things", before anything is saved. */
    effectOf: (m: Member, e: Omit<PlanEvent, "id" | "name">) => change(m, (at) => eventEffect(at, e)),
  };
}

/** The moment a batch of a file was roasted. Without a time it stands at noon. */
export const batchAt = (on: PlainDate, minutes: number | null, timeZone: string): Date =>
  atLocal(on, minutes ?? 720, timeZone);
