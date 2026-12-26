import type { UnitOfWork } from "../../ports/unit-of-work";
import { tellAt } from "../../regular/rhythm";
import type { Clock } from "../../shared/clock";
import { localTime } from "../../shared/local-time";
import type { PlainDate } from "../../shared/plain-date";
import { Refused } from "../../shared/refused";
import { SYSTEM } from "../../shared/who";
import { goesOutOn } from "../../wholesale/on-its-way";
import type { Tx } from "../tx";
import type { WholesaleOrder } from "./book";
import { planRegular } from "./plan-regular";
import { daysOf, roastsWithAll, suppliersOf } from "./sheet";
import { ANSWER_DAYS, endOrder, placeAsked, tellCompany, tellShopAsked } from "./steps";

// What happens to orders of businesses without anybody pressing a button (docs/JOBS_AND_MESSAGES.md): the next turn of regular
// ones, roasts that are moved or called off, and questions that nobody answers.

export interface WholesaleClockDeps {
  readonly unit: UnitOfWork<Tx>;
  readonly clock: Clock;
}
const DAY = 86_400_000;

export function makeWholesaleClock({ unit, clock }: WholesaleClockDeps) {
  /** One after the other. One that fails does not hold up the others. */
  async function each(
    ids: readonly string[],
    wrong: unknown[],
    work: (tx: Tx, id: string, now: Date) => Promise<void>,
  ): Promise<void> {
    for (const id of ids) {
      await unit.run(SYSTEM, (tx) => work(tx, id, clock.now())).catch((error: unknown) => wrong.push(error));
    }
  }
  const withOrder =
    (work: (tx: Tx, order: WholesaleOrder, now: Date) => Promise<void>) =>
    async (tx: Tx, id: string, now: Date): Promise<void> => {
      const order = await tx.wholesale.order({ id });
      if (order && (order.status === "asked" || order.status === "placed")) await work(tx, order, now);
    };

  return {
    /** Every ten minutes. */
    async plan(): Promise<void> {
      const wrong: unknown[] = [];
      const due = await unit.look(SYSTEM, (tx) => tx.wholesale.due(clock.now()));
      await each(due.roastChanged, wrong, withOrder(followRoast));
      await each(due.unanswered, wrong, withOrder(waitedTooLong));
      await each(due.toTell, wrong, withOrder(tellBefore));
      await each(due.regulars, wrong, async (tx, id, now) => {
        const r = await tx.wholesale.regular(id);
        if (!r) return;
        if (r.status === "paused") {
          // Some days before its end, so that the first roast after it still takes the order.
          await tx.wholesale.saveRegular(id, { status: "active", pausedUntil: null });
          await planRegular(tx, { ...r, status: "active", pausedUntil: null }, now, r.pausedUntil);
          return;
        }
        await planRegular(tx, r, now);
      });
      for (const { shopId, orderIds } of due.forgotten)
        await unit
          .run(SYSTEM, (tx) => askWhetherOut(tx, shopId, orderIds, clock.now()))
          .catch((error: unknown) => wrong.push(error));
      if (wrong.length > 0) throw wrong[0];
    },
  };
}
export type WholesaleClock = ReturnType<typeof makeWholesaleClock>;

/** The bags of a day were promised, and nobody has said that they left. Without that word nothing stands on an invoice. */
async function askWhetherOut(tx: Tx, shopId: string, orderIds: readonly string[], now: Date): Promise<void> {
  const still = await tx.wholesale.orders({ shopId, statuses: ["placed"] });
  const asked = still.filter((o) => orderIds.includes(o.id) && o.askedOutAt === null);
  if (asked.length === 0) return;
  for (const order of asked) await tx.wholesale.saveOrder(order.id, { askedOutAt: now });
  await tx.outbox.add({
    kind: "email",
    email: "wholesale_forgotten",
    about: { roasteryId: shopId, at: now.toISOString() },
  });
}

/** The roast of an order is on another day, or there is none any more. The order goes along, or into the next one that fits. */
async function followRoast(tx: Tx, order: WholesaleOrder, now: Date): Promise<void> {
  const company = await tx.wholesale.company({ id: order.companyId });
  if (!company) return;
  const [supplier] = await suppliersOf(tx, company, order.shopId);
  const roast = order.roastId ? await tx.roasts.get(order.roastId) : null;
  const tell = async (was: PlainDate | null) => {
    if (order.status === "placed")
      await tellCompany(tx, "business_moved", {
        orderId: order.id,
        was: was ?? "",
        at: now.toISOString(),
      });
  };
  const [shop] = await tx.shopping.shops([order.shopId]);
  const zone = shop?.timeZone ?? "UTC";
  if (roast && roast.status !== "cancelled") {
    await tx.wholesale.saveOrder(order.id, {
      roastOn: roast.roastOn,
      openUntil: roast.orderBy,
      goesOutOn: goesOutOn(order.getsThere, daysOf(roast, zone)),
    });
    if (roast.roastOn !== order.roastOn) await tell(order.goesOutOn);
    return;
  }
  const coffees = (supplier?.list ?? []).filter((c) => order.lines.some((l) => l.rowId === c.rowId));
  const next =
    coffees.length === order.lines.length
      ? roastsWithAll(coffees)
          .map((r) => ({ r, out: goesOutOn(order.getsThere, daysOf(r, zone)) }))
          // An event does not wait.
          .filter(({ out }) => order.event === null || out <= order.event.on)[0]
      : undefined;
  if (next) {
    await tx.wholesale.saveOrder(order.id, {
      roastId: next.r.id,
      roastOn: next.r.roastOn,
      openUntil: next.r.orderBy,
      goesOutOn: next.out,
    });
    await tell(order.goesOutOn);
    return;
  }
  await endOrder(tx, order, { by: "clock", because: "no_roast", now });
  await tellCompany(tx, "business_called_off", { orderId: order.id });
  const regular = order.regularId ? await tx.wholesale.regular(order.regularId) : null;
  if (regular) await planRegular(tx, regular, now);
}

/** Orders for its roast have closed, and the roaster has not said yes. It can still say it for the next roast, but not for good. */
async function waitedTooLong(tx: Tx, order: WholesaleOrder, now: Date): Promise<void> {
  const isOver = order.kind === "event" || now.getTime() - order.createdAt.getTime() > ANSWER_DAYS * DAY;
  const company = await tx.wholesale.company({ id: order.companyId });
  const [supplier] = company ? await suppliersOf(tx, company, order.shopId) : [];
  const coffees = (supplier?.list ?? []).filter((c) => order.lines.some((l) => l.rowId === c.rowId));
  const [next] = coffees.length === order.lines.length ? roastsWithAll(coffees) : [];
  if (isOver || !supplier || !next) {
    await endOrder(tx, order, { by: "clock", because: "no_answer", now });
    await tellCompany(tx, "business_answer", { orderId: order.id });
    return;
  }
  await tx.wholesale.saveOrder(order.id, {
    roastId: next.id,
    roastOn: next.roastOn,
    openUntil: next.orderBy,
    goesOutOn: goesOutOn(order.getsThere, daysOf(next, supplier.shop.timeZone)),
  });
  await tellShopAsked(tx, order.id, true);
}

/** "We email you the day before each cutoff" (Web 13.12), with what it costs. From now on the price stands. */
async function tellBefore(tx: Tx, order: WholesaleOrder, now: Date): Promise<void> {
  const [shop] = await tx.shopping.shops([order.shopId]);
  if (!shop || !order.openUntil || order.openUntil <= now || tellAt(order.openUntil, shop.timeZone) > now)
    return;
  // Nobody reads it at night, and a turn that was planned this evening can wait for the morning.
  if (localTime(now, shop.timeZone).minutes < 8 * 60) return;
  try {
    await placeAsked(tx, order, { now });
  } catch (error) {
    if (!(error instanceof Refused)) throw error;
    await endOrder(tx, order, { by: "clock", because: "sold_out", now });
    await tellCompany(tx, "business_called_off", { orderId: order.id });
    const regular = order.regularId ? await tx.wholesale.regular(order.regularId) : null;
    if (regular) await planRegular(tx, regular, now);
    return;
  }
  await tx.wholesale.saveOrder(order.id, { toldAt: now });
  await tellCompany(tx, "business_soon", { orderId: order.id });
}
