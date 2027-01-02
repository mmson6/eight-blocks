import { applyRate, type Cents, cents } from "../../shared/money";
import type { PlainDate } from "../../shared/plain-date";
import { NotFound } from "../../shared/refused";
import type { StopRecord } from "../problems/stops";
import type { Tx } from "../tx";
import type { WholesaleBill, WholesaleLine, WholesaleOrder } from "./book";
import { makeRoom, mayChange, voidIfNothing } from "./on-a-bill";
import { planRegular } from "./plan-regular";
import { sumOf } from "./sheet";
import { endOrder, tellCompany } from "./steps";

// A roast is stopped (docs/PROBLEMS.md, part 4), and a café has ordered from it. It would sell it on by the cup. So nothing of it leaves the shop anymore,
// and nobody pays for what has left.

type WithBags = Pick<WholesaleOrder, "roastOn" | "lines">;
/** The day on the bags. */
export const dayOfLine = (order: WithBags, l: WholesaleLine): PlainDate | null =>
  l.roasted?.on ?? order.roastOn;

/** What in this order is from a roast that is stopped now. Until everybody is told the whole order stays in the shop. */
export async function stoppedIn(
  tx: Tx,
  order: WithBags,
): Promise<readonly { readonly line: WholesaleLine; readonly stop: StopRecord }[]> {
  const found: { line: WholesaleLine; stop: StopRecord }[] = [];
  for (const line of order.lines) {
    const day = dayOfLine(order, line);
    if (!line.productId || !day) continue;
    // Nobody should drink it, or it is only not right. The first counts more.
    const stop =
      (await tx.stops.running(line.productId, day, "safety")) ??
      (await tx.stops.running(line.productId, day, "quality"));
    if (stop) found.push({ line, stop });
  }
  return found;
}

/**
 * It comes off its bill, or off the next one if this one is paid, or somebody is paying it. Its tax and our share are what all of it makes, less what
 * came off before. Each part rounded alone would leave a cent, or take one too many.
 */
export async function comesOff(
  tx: Tx,
  order: WholesaleOrder,
  o: { readonly coffee: Cents; readonly because: string; readonly by: string; readonly now: Date },
): Promise<{ readonly next: boolean; readonly cents: Cents }> {
  const bill: WholesaleBill | null = order.billId ? await tx.wholesale.bill({ id: order.billId }) : null;
  const isOpen = bill !== null && mayChange(bill);
  const before = await tx.wholesale.credits({ orderId: order.id });
  const gone = (pick: "coffee" | "tax" | "fee") => before.reduce((n, c) => n + c[pick], 0);
  const rest = (bps: number, pick: "tax" | "fee") =>
    cents(applyRate(cents(gone("coffee") + o.coffee), bps) - gone(pick));
  const tax = rest(order.taxBps, "tax");
  await tx.wholesale.addCredit({
    orderId: order.id,
    shopId: order.shopId,
    companyId: order.companyId,
    coffee: o.coffee,
    tax,
    fee: rest(order.feeBps, "fee"),
    because: o.because,
    billId: isOpen ? bill.id : null,
    givenBy: o.by,
    givenAt: o.now,
  });
  if (isOpen) {
    await makeRoom(tx, bill);
    await voidIfNothing(tx, bill);
  }
  return { next: !isOpen, cents: cents(o.coffee + tax) };
}

/**
 * Everybody is told now. What has not left is taken out of its order, and an order of which nothing is left ends. What has left comes off the invoice, all of
 * it: nobody may serve it, and what a café gets instead is an order of its own. It can be asked twice for the same roast, and does it once.
 */
export async function stopForBusinesses(tx: Tx, stop: StopRecord, now: Date): Promise<void> {
  const all = await tx.wholesale.withCoffee(stop);
  if (all.length === 0) return;
  // One of them can be on its way out in this minute, or somebody pays its invoice.
  await tx.wholesale.holdAll({ orders: all.map((o) => o.number) });
  for (const { id } of all) {
    const order = await tx.wholesale.order({ id });
    if (!order) throw new NotFound("order");
    const isIt = (l: WholesaleLine) =>
      l.productId === stop.productId && dayOfLine(order, l) === stop.roastedOn;
    const lines = order.lines.filter((l) => !isIt(l));
    const name = order.lines.find(isIt)?.name ?? "";
    const takenOut = [
      ...order.takenOut,
      ...order.lines
        .filter(isIt)
        .map((line) => ({ stopId: stop.id, kind: stop.kind, roastedOn: stop.roastedOn, line })),
    ];
    const tell = (what: "all" | "part" | "out", more: Readonly<Record<string, string>> = {}) =>
      tellCompany(tx, "business_stopped", {
        orderId: order.id,
        stopId: stop.id,
        coffee: name,
        what,
        ...more,
      });
    if (order.status === "placed" && lines.length > 0) {
      const coffee = sumOf(lines);
      const tax = applyRate(coffee, order.taxBps);
      await tx.wholesale.saveOrder(order.id, { lines, takenOut, coffee, tax });
      await tell("part");
    } else if (order.status === "placed") {
      await tx.wholesale.saveOrder(order.id, { takenOut });
      await endOrder(tx, order, { by: "roastery", because: "batch_stopped", now });
      await tell("all");
      const regular = order.regularId ? await tx.wholesale.regular(order.regularId) : null;
      if (regular) await planRegular(tx, regular, now);
    } else if (order.status === "out") {
      const isNew = (l: WholesaleLine) => isIt(l) && !l.stopId;
      const before = (await tx.wholesale.credits({ orderId: order.id })).reduce((n, c) => n + c.coffee, 0);
      const coffee = cents(Math.min(sumOf(order.lines.filter(isNew)), order.coffee - before));
      await tx.wholesale.saveOrder(order.id, {
        lines: order.lines.map((l) => (isNew(l) ? { ...l, stopId: stop.id } : l)),
      });
      if (coffee === 0) {
        await tell("out");
        continue;
      }
      const off = await comesOff(tx, order, {
        coffee,
        because: `Its roast was stopped: ${name}`,
        by: "stop",
        now,
      });
      await tell("out", {
        cents: String(off.cents),
        ...(off.next ? { next: "yes" } : {}),
      });
    }
  }
}

/** An order that a stop has changed or ended before it left. */
export const wasChanged = (order: WholesaleOrder): boolean =>
  order.takenOut.length > 0 &&
  (order.status === "placed" || (order.status === "cancelled" && order.ended?.because === "batch_stopped"));

/**
 * It had left all the same: a tablet without a signal says so only now. So what the stop has taken out of it is with them, though they have read that it
 * does not come. The order as it was when it left.
 */
export function asItLeft(order: WholesaleOrder): WholesaleOrder {
  if (!wasChanged(order)) return order;
  const back = order.takenOut.map((t) => t.line);
  const lines = [...back, ...order.lines.filter((l) => !back.some((b) => b.rowId === l.rowId))];
  const coffee = sumOf(lines);
  return { ...order, lines, coffee, tax: applyRate(coffee, order.taxBps), takenOut: [], ended: null };
}

/** "All roasted" came later than the stop, or said another day. Whoever has bags of it, or waits for them, hears it now. */
export async function joinStopsOfBusinesses(
  tx: Tx,
  coffees: readonly string[],
  roastedOn: PlainDate,
  now: Date,
): Promise<void> {
  for (const productId of coffees)
    for (const kind of ["safety", "quality"] as const) {
      const stop = await tx.stops.running(productId, roastedOn, kind);
      if (stop?.toldAt) await stopForBusinesses(tx, stop, now);
    }
}
