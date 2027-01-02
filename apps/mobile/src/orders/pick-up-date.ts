import { say } from "@eightblocks/phone/kit/say";
import { feel } from "@eightblocks/phone/platform/feel";
import { shortCoffee } from "@eightblocks/words";
import { type CalendarDate, putIntoCalendar } from "../platform/calendar";

const HALF_AN_HOUR = 1_800_000;

/** The day on which something can be picked up, for the calendar of the phone (App 4.23). */
export function pickUpDate(o: {
  /** A line in the list of orders knows only the name of the shop. */
  readonly shop: { readonly name: string; readonly address?: string };
  readonly pickupFrom: string | null;
  readonly coffees: readonly { readonly name: string }[];
}): CalendarDate | null {
  if (!o.pickupFrom) return null;
  const from = new Date(o.pickupFrom);
  return {
    title: `Pick up ${shortCoffee(o.coffees[0]?.name ?? "coffee")}`,
    where: o.shop.name,
    address: o.shop.address ?? "",
    from,
    until: new Date(from.getTime() + HALF_AN_HOUR),
  };
}

/** True: it is in there now, as far as the phone says. */
export async function noteDate(date: CalendarDate): Promise<boolean> {
  try {
    const how = await putIntoCalendar(date);
    if (how === "saved") {
      feel.done();
      say("In your calendar");
    }
    return how !== "closed";
  } catch {
    feel.no();
    say("Your phone has no calendar that takes it");
    return false;
  }
}
