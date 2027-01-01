import { daysOfRhythm, giveUpOn, knownUntil, roastFor, tellAt } from "../../regular/rhythm";
import { localTime } from "../../shared/local-time";
import { addDays, type PlainDate } from "../../shared/plain-date";
import { closeOne } from "../close-checkout";
import type { MenuCoffee } from "../menu";
import type { Tx } from "../tx";
import type { RegularOrder, SkippedBecause, Turn } from "./book";

// Which day comes next, and with which roast. Asked again whenever something changes, so nobody waits for a roast that was
// moved or called off.

/** So many days of the rhythm we look ahead for one that has a roast. */
const TRIES = 26;

export async function coffeeOf(tx: Tx, r: RegularOrder): Promise<MenuCoffee> {
  const [coffee] = await tx.shopping.menu([r.variantId], { withoutRegular: r.id });
  if (!coffee) throw new Error(`The size ${r.variantId} of a regular order is gone`);
  return coffee;
}

/** Nothing is charged for this turn as it stood. The bank lets the money go, and the checkout is closed. */
export async function letGo(tx: Tx, turn: Turn, now: Date): Promise<void> {
  if (!turn.checkoutId) return;
  const closed = await closeOne(tx, turn.checkoutId, now);
  if (closed?.paymentId) await tx.outbox.add({ kind: "let_go", about: { paymentId: closed.paymentId } });
}

/** The bank is asked anew for this turn: other coffee, other card, other day. */
export async function askAnew(tx: Tx, turn: Turn, now: Date): Promise<void> {
  await letGo(tx, turn, now);
  await tx.regulars.saveTurn(turn.id, {
    status: "planned",
    checkoutId: null,
    toldAt: null,
    round: turn.round + 1,
  });
}

/** They changed an address that a regular order goes to. What we have said for the next one was for the old one, so we say it anew. */
export async function askAgainFor(
  tx: Tx,
  o: { readonly userId: string; readonly addressId: string },
  now: Date,
): Promise<void> {
  for (const id of await tx.regulars.ofPerson(o.userId)) {
    const r = await tx.regulars.get(id);
    const turn = r?.addressId === o.addressId && r.get === "shipping" ? await tx.regulars.openTurn(id) : null;
    if (turn && turn.status !== "planned" && turn.chargeAt && turn.chargeAt > now)
      await askAnew(tx, turn, now);
  }
}

/** It does not happen this time. The next one is planned at once. */
export async function skipTurn(
  tx: Tx,
  r: RegularOrder,
  turn: Turn,
  because: SkippedBecause,
  now: Date,
): Promise<void> {
  await letGo(tx, turn, now);
  await tx.regulars.saveTurn(turn.id, { status: "skipped", because, checkoutId: null });
  if (because === "customer" || because === "stopped" || because === "paused") return;
  await tx.outbox.add({
    kind: "email",
    email: "regular_skipped",
    about: { regularId: r.id, turnId: turn.id },
  });
}

/**
 * Finds the roast for the next turn, and makes the turn if there is none. A day for which no roast fits anymore is skipped,
 * and we say so. Days that lie in the past, or that somebody skipped, are passed in silence.
 */
export async function planNext(tx: Tx, r: RegularOrder, now: Date): Promise<void> {
  if (r.status !== "active") return;
  const coffee = await coffeeOf(tx, r);
  const { timeZone } = coffee.shop;
  const today = localTime(now, timeZone).day;
  const before = await tx.regulars.lastRoast(r.id);
  const find = (day: PlainDate) =>
    roastFor(day, r.everyWeeks, coffee.roasts, {
      quantity: r.quantity,
      after: before?.roastOn ?? null,
      until: knownUntil(today),
    });
  const withRoast = (roast: { id: string; roastOn: PlainDate; orderBy: Date } | null) => ({
    roastId: roast?.id ?? null,
    roastOn: roast?.roastOn ?? null,
    chargeAt: roast?.orderBy ?? null,
    tellAt: roast ? tellAt(roast.orderBy, timeZone) : null,
  });

  const open = await tx.regulars.openTurn(r.id);
  if (open) {
    // Orders have closed: now it is charged, or it is over. Somebody else decides that (`turns.ts`).
    if (open.chargeAt && open.chargeAt <= now) return;
    const found = find(open.plannedOn);
    const stays =
      found.roast?.id === open.roastId &&
      found.roast.roastOn === open.roastOn &&
      found.roast.orderBy.getTime() === open.chargeAt?.getTime();
    if (stays) return;
    if (found.roast || giveUpOn(open.plannedOn, timeZone) > now) {
      // The day is another one now, so what we said about it is no longer true.
      if (open.status !== "planned") await askAnew(tx, open, now);
      await tx.regulars.saveTurn(open.id, withRoast(found.roast));
      return;
    }
    await skipTurn(tx, r, open, found.because, now);
  }

  const last = before?.plannedOn ?? addDays(r.anchor, -1);
  const from = last >= today ? addDays(last, 1) : today;
  const days = daysOfRhythm(r.anchor, r.everyWeeks, from, TRIES);
  const known = new Set((await tx.regulars.turnsFrom(r.id, from)).map((t) => t.plannedOn));
  for (const day of days) {
    if (known.has(day)) continue;
    const { roast } = find(day);
    if (!roast && giveUpOn(day, timeZone) <= now) continue;
    await tx.regulars.addTurn(r.id, {
      plannedOn: day,
      status: "planned",
      because: null,
      toldAt: null,
      checkoutId: null,
      ...withRoast(roast),
    });
    return;
  }
}
