import type { CoffeeCard, RoasterLine } from "@eightblocks/contracts";
import * as w from "@eightblocks/words";

/** "Roasts Tue, Apr 20", or that a bag stands on the shelf. */
export const stateOf = (c: Pick<CoffeeCard, "ready" | "roast">, today: string): string =>
  c.ready ? "Ready now" : c.roast ? `Roasts ${w.day(c.roast.on, today)}` : "";

/** "Logan Square, 0.8 mi" */
export const whereText = (area: string | null, miles: number | null): string =>
  [area, miles === null ? null : w.miles(miles)].filter(Boolean).join(", ");

/** "Logan Square, 0.8 mi. Roasts Tuesday" */
export function roasterSays(r: RoasterLine, today: string, withArea = true): string {
  const where = whereText(withArea ? r.area : null, r.miles);
  const does = r.away
    ? r.away.until
      ? `Back ${w.day(r.away.until, today)}`
      : "Takes a break"
    : r.nextRoast
      ? `Roasts ${w.when(r.nextRoast, today)}`
      : "";
  return [where, does].filter(Boolean).join(". ");
}

/** "By 6:00 pm today", "By Mon, 6:00 pm" */
export function byText(orderBy: string, timeZone: string, today: string): string {
  const time = w.time(orderBy, timeZone).replace("12:00 pm", "noon");
  const day = w.dayAt(orderBy, timeZone);
  return day === today ? `By ${time} today` : `By ${w.day(day, today).split(",")[0]}, ${time}`;
}

const COUNTRIES =
  /^(Bolivia|Brazil|Burundi|Colombia|Congo|Costa Rica|Cuba|Dominican Republic|Ecuador|El Salvador|Ethiopia|Guatemala|Haiti|Hawaii|Honduras|India|Indonesia|Jamaica|Kenya|Malawi|Mexico|Myanmar|Nicaragua|Panama|Papua New Guinea|Peru|Rwanda|Sumatra|Tanzania|Thailand|Timor|Uganda|Vietnam|Yemen|Zambia) (?=\S+ \S)/;
/** "Ethiopia Guji Hambela" is "Guji Hambela" where there is little room. What is left still has two words, and "Decaf" always stays. */
export const shortCoffee = (name: string): string => name.replace(COUNTRIES, "");
