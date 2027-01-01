import {
  comesNext,
  type RegularNow,
  regularNow,
  type TurnFacts,
  type TurnNow,
  turnNow,
} from "../../regular/regular-now";
import {
  daysOfRhythm,
  firstAfterBreak,
  isAfterLastDay,
  knownUntil,
  likelyDay,
  roastFor,
} from "../../regular/rhythm";
import { localTime } from "../../shared/local-time";
import type { PlainDate } from "../../shared/plain-date";
import type { MenuCoffee } from "../menu";
import type { Tx } from "../tx";
import type { RegularOrder, Turn } from "./book";
import { sizeOf, whyNot } from "./terms";

/** One of the next days. `plannedOn`: the day of the rhythm. `on`: the day of its roast, as far as we know it. */
interface ComingTurn {
  readonly plannedOn: PlainDate;
  readonly on: PlainDate;
  readonly state: TurnNow;
}
export interface StandsNow {
  readonly state: RegularNow;
  /** The turn that waits and the two after it, also those that somebody skipped and could still bring back. */
  readonly turns: readonly ComingTurn[];
  /** The one that comes next, as far as anybody knows. After a long break of the shop it is none of `turns`. */
  readonly next: Omit<ComingTurn, "plannedOn"> | null;
}

/** What is true about a regular order, for every page, list and letter about it. */
export async function standsNow(tx: Tx, r: RegularOrder, coffee: MenuCoffee, now: Date): Promise<StandsNow> {
  const { timeZone, pausedUntil } = coffee.shop;
  const stands = { why: whyNot(coffee, sizeOf(coffee, r), r.get), backOn: pausedUntil };
  const today = localTime(now, timeZone).day;
  const lastDay = await tx.notices.lastOrderOn(r.shopId);
  const facts = r.status === "active" ? await comingTurns(tx, r, coffee, { today, lastDay }) : [];
  const turns = facts.map((t) => ({ plannedOn: t.plannedOn, on: t.on, state: turnNow(t, stands, timeZone) }));
  const later = turns.length > 0 ? firstAfterBreak(r, stands, coffee.roasts) : null;
  const afterBreak: StandsNow["next"] =
    later && !isAfterLastDay(lastDay, { day: later, closes: null }, timeZone)
      ? { on: later, state: { is: "planned", until: null } }
      : null;
  return {
    state: regularNow({ ...r, ...stands, lastDay, today, turns }),
    turns,
    next: comesNext(turns) ?? afterBreak,
  };
}

const SHOWN = 3;
async function comingTurns(
  tx: Tx,
  r: RegularOrder,
  coffee: MenuCoffee,
  { today, lastDay }: { readonly today: PlainDate; readonly lastDay: PlainDate | null },
): Promise<(TurnFacts & { readonly plannedOn: PlainDate })[]> {
  const open = await tx.regulars.openTurn(r.id);
  // Its roast can have moved to a day after that of the rhythm, and then it still comes.
  const from = open && open.plannedOn < today ? open.plannedOn : today;
  const rows = await tx.regulars.turnsFrom(r.id, from);
  const found: (TurnFacts & { readonly plannedOn: PlainDate })[] = [];
  for (const day of daysOfRhythm(r.anchor, r.everyWeeks, from, 2 * SHOWN + 8)) {
    if (found.length === SHOWN) break;
    const row = rows.find((t) => t.plannedOn === day);
    const isOpen = open?.plannedOn === day;
    const { roast } = roastFor(day, r.everyWeeks, coffee.roasts, { quantity: 1, until: knownUntil(today) });
    // The shop does not sell here anymore by then.
    const closes = (isOpen ? open.chargeAt : roast?.orderBy) ?? null;
    if (isAfterLastDay(lastDay, { day, closes }, coffee.shop.timeZone)) break;
    const isAfterOpen = open !== null && day > open.plannedOn;
    const isSkipped = row?.status === "skipped";
    // Only their own word can be taken back, and only while orders are open.
    const isTheirs = isSkipped && row.because === "customer" && (roast !== null || isAfterOpen);
    if (row?.status === "charged" || !(isOpen || (isSkipped ? isTheirs : isAfterOpen))) continue;
    found.push({
      plannedOn: day,
      on: (isOpen ? open.roastOn : roast?.roastOn) ?? likelyDay(day, r.everyWeeks, coffee.roasts),
      closes: isOpen ? open.chargeAt : null,
      isSkipped,
      bank: isOpen ? await saidByTheBank(tx, open) : null,
    });
  }
  return found;
}
async function saidByTheBank(tx: Tx, t: Turn): Promise<TurnFacts["bank"]> {
  if ((t.status !== "set_aside" && t.status !== "card_failed") || !t.checkoutId) return null;
  return { said: t.status, total: (await tx.checkouts.get(t.checkoutId)).total };
}
