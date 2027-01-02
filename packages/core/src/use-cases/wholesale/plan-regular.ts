import { daysOfRhythm, giveUpOn, isAfterLastDay, knownUntil, roastFor } from "../../regular/rhythm";
import { localTime } from "../../shared/local-time";
import { cents } from "../../shared/money";
import { addDays, type PlainDate } from "../../shared/plain-date";
import { goesOutOn } from "../../wholesale/on-its-way";
import { isThereFor } from "../menu";
import type { Tx } from "../tx";
import type { NewWholesaleOrder, WholesaleRegular } from "./book";
import { isAllOver } from "./over";
import { daysOf, priced, roastsWithAll, shipToOf, suppliersOf, unpaidBill } from "./sheet";
import { factsFor, lineFrom, tellCompany } from "./steps";

/** Nothing in it comes back. It would be the same letter every week, so it waits until they have picked another coffee. */
export const waitForAnother = (tx: Tx, r: Pick<WholesaleRegular, "id">): Promise<void> =>
  tx.wholesale.saveRegular(r.id, { status: "paused", pausedUntil: null });

/** So many days of the rhythm we look ahead for one that has a roast. */
const TRIES = 26;

/**
 * The next turn of a regular order is an order like every other one, and it exists as soon as its roast does. So it stands in the
 * roast plan, and the company can change it until orders close. After that the next one is planned.
 */
export async function planRegular(
  tx: Tx,
  r: WholesaleRegular,
  now: Date,
  /** A pause ends on this day. */
  notBefore: PlainDate | null = null,
): Promise<void> {
  if (r.status !== "active") return;
  const { open, last, known } = await tx.wholesale.turns(r.id);
  if (open) return;
  const account = await tx.wholesale.account({ id: r.accountId });
  const company = await tx.wholesale.company({ id: r.companyId });
  if (!company || account?.status !== "open") return;
  // New orders wait everywhere. As soon as it is paid, the clock plans the next turn.
  if (await unpaidBill(tx, company.id, now)) return;
  const [supplier] = await suppliersOf(tx, company, r.shopId, { alsoAway: true });
  if (!supplier?.way) return;
  const { way } = supplier;
  // On a break nothing of it can be ordered. A turn that falls into it is left out, and the company hears it in time. If they are back before orders
  // for its roast close, it comes.
  const isAway = !supplier.shop.takesOrders;
  const { timeZone } = supplier.shop;
  const today = localTime(now, timeZone).day;
  // What is sold out is left out this time. If nothing is left, there is no turn.
  const coffees = supplier.list.filter((c) => r.lines.some((l) => l.rowId === c.rowId));
  const isGone = !isAway && (await isAllOver(tx, r));
  const roasts = roastsWithAll(coffees).map((x) => ({ ...x, room: null }));
  const facts = await factsFor(tx, company, [supplier], now);
  const lastDay = await tx.notices.lastOrderOn(r.shopId);
  const base = {
    accountId: r.accountId,
    shopId: r.shopId,
    companyId: r.companyId,
    kind: "regular" as const,
    regularId: r.id,
    getsThere: way,
    grind: company.grind,
    shipTo: shipToOf(company),
    event: null,
    words: null,
    taxFiledBy: supplier.shop.market.taxFiledBy,
    placedBy: null,
    createdAt: now,
  };

  // Never before the day it begins with, or the day a pause ends.
  const soonest = [today, r.anchor, notBefore ?? today].sort().at(-1) as PlainDate;
  const from: PlainDate = last && last.plannedOn >= soonest ? addDays(last.plannedOn, 1) : soonest;
  for (const day of daysOfRhythm(r.anchor, r.everyWeeks, from, TRIES)) {
    if (known.includes(day)) continue;
    const found = roastFor(day, r.everyWeeks, roasts, {
      quantity: 1,
      after: last?.roastOn ?? null,
      until: knownUntil(today),
    });
    const roast = found.roast && isThereFor(supplier.shop, found.roast) ? found.roast : null;
    // It stops selling here before that. The letter about the last one has said so.
    if (isAfterLastDay(lastDay, { day, closes: roast?.orderBy ?? null }, timeZone)) return;
    if (!roast) {
      // Its shop can still add a roast that fits. After that this turn has none, and we say so.
      if (giveUpOn(day, timeZone) > now) return;
      const nothing: NewWholesaleOrder = {
        ...base,
        status: "placed",
        plannedOn: day,
        roastId: null,
        roastOn: null,
        openUntil: null,
        goesOutOn: null,
        lines: [],
        coffee: cents(0),
        taxBps: 0,
        tax: cents(0),
        feeBps: 0,
        placedAt: null,
      };
      const { id } = await tx.wholesale.addOrder(nothing);
      await tx.wholesale.saveOrder(id, {
        status: "cancelled",
        ended: {
          at: now,
          by: "clock",
          because: isAway ? "shop_away" : isGone ? "gone" : coffees.length === 0 ? "sold_out" : "no_roast",
        },
      });
      await tellCompany(tx, "business_skipped", { orderId: id });
      if (isGone) return waitForAnother(tx, r);
      continue;
    }
    const lines = coffees.map((c) => ({
      ...lineFrom(c),
      bags: r.lines.find((l) => l.rowId === c.rowId)?.bags ?? 1,
    }));
    const p = priced(supplier, way, roast, lines, facts);
    await tx.wholesale.addOrder({
      ...base,
      status: "placed",
      plannedOn: day,
      roastId: roast.id,
      roastOn: roast.roastOn,
      openUntil: roast.orderBy,
      goesOutOn: goesOutOn(way, daysOf(roast, timeZone)),
      lines: p.lines,
      coffee: p.coffee,
      taxBps: p.taxBps,
      tax: p.tax,
      feeBps: p.feeBps,
      placedAt: now,
    });
    return;
  }
}
