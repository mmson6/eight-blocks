import type { RoastPlan } from "@eightblocks/contracts";
import * as w from "@eightblocks/words";

// An empty list says what comes next, and when. Otherwise somebody at the counter does not know whether nothing is there, or nothing works.

interface Clock {
  readonly timeZone: string;
  readonly today: string;
  /** The clock of the server. */
  readonly now: string;
}
/** "today at 6:00 pm", "tomorrow at 10:00 am", "on Wednesday, 10:00 am" */
function moment(at: string, { timeZone, today }: Clock): string {
  const day = w.onWhen(w.dayAt(at, timeZone), today);
  return `${day}${day.startsWith("on ") ? "," : " at"} ${w.time(at, timeZone)}`;
}
const LATER = "Everybody who orders for pickup stands here as soon as their bags are ready.";

/** Below "Nobody has a bag here." */
export function nextOnShelf(
  next: Pick<RoastPlan, "on" | "pickupFrom" | "bagsToPack"> | null,
  clock: Clock,
): string {
  if (!next || Date.parse(next.pickupFrom) <= Date.parse(clock.now)) return LATER;
  return next.bagsToPack.some((b) => b.get === "pickup")
    ? `The next ones are ready ${moment(next.pickupFrom, clock)}.`
    : LATER;
}

/** The list of what waits for a roast: a title, and what stands below it. */
export function nextToRoast(
  next: { readonly on: string; readonly orderBy: string } | null,
  clock: Clock,
): { readonly title: string; readonly text: string } {
  const isOpen = next !== null && Date.parse(next.orderBy) > Date.parse(clock.now);
  return isOpen
    ? {
        title: `No order for ${w.when(next.on, clock.today)} yet.`,
        text: `Orders close ${moment(next.orderBy, clock)}.`,
      }
    : { title: "Nobody waits for a roast.", text: "New orders stand here until they are roasted." };
}
