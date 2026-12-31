import { clock, day, list, monthDay, monthDayYear, percent, sentence, weekdayLong } from "./base";

// The shops as we see them (Web 10.7, 10.8).

export const SHOP_STATES: Readonly<Record<string, string>> = {
  prepared: "We type it in",
  waiting: "Waiting",
  open: "Open",
  held: "Stopped",
  paused: "Paused",
  leaving: "Leaving",
  setting_up: "Getting ready",
  page_only: "Only a page",
  left: "Left",
};
/**
 * "20% on a customer’s first order that we bring, 10% on repeat orders, and nothing on your own customers". In basis points. `then`: when the first
 * one ends, and what comes after it.
 */
export function feesSay(
  r: { readonly first: number; readonly repeat: number; readonly own: number },
  then: { readonly lastDay: string; readonly first: number } | null = null,
): string {
  const first = `${percent(r.first)} on a customer’s first order that we bring${
    then ? ` until ${monthDay(then.lastDay)}, then ${percent(then.first)}` : ""
  }`;
  return `${first}, ${percent(r.repeat)} on repeat orders, and ${r.own === 0 ? "nothing" : percent(r.own)} on your own customers`;
}
/** Why a shop takes no new orders, in two or three words. */
export const HELD_WHY: Readonly<Record<string, string>> = {
  license_ran_out: "License ran out",
  agreement_missing: "New agreement not signed",
  details_unconfirmed: "No answer to our yearly question",
  bank_missing: "No bank yet",
  us: "Stopped by us",
};
export const PAPER_KINDS: Readonly<Record<string, string>> = {
  retail_food: "Retail food license",
  wholesale_food: "Wholesale license",
  renewal_receipt: "Receipt for the renewal",
  organic: "Organic certificate",
};
/**
 * A paper that does not fit, and what we write then (docs/WORDS.md, part 5). One of us picks one on 10.8 and puts in what stands on this
 * paper. The first two fit a certificate, too.
 */
const DOES_NOT_FIT = [
  {
    when: "It is cut off or not sharp",
    text: "The photo is cut off or not sharp, so we cannot read all of it. Please send it once more, with all four corners in the picture.",
  },
  { when: "It has ended", text: "This one has ended. Send the new one, and we check it the same day." },
  {
    when: "It has another name",
    text: "The license has another name than your page. Which one is right? Change the name here, or send the license that goes with it.",
  },
  {
    when: "It is for another address",
    text: "The license is for another address than your page. Where do you roast? We need the one for that place.",
  },
  {
    when: "It is another kind of license",
    text: "This is another kind of license. We need the one for food.",
  },
  {
    when: "It is for wholesale alone",
    text: "This license is for wholesale. People at home buy from you here, and that counts as retail. Please send the one for retail food.",
  },
  {
    when: "It is the one of a shared kitchen",
    text: "This is the license of the kitchen in which you roast. Please send the one in your own name.",
  },
] as const;
export const paperDoesNotFit = (kind: string) =>
  kind === "organic" ? DOES_NOT_FIT.slice(0, 2) : DOES_NOT_FIT;
/** What a shop still needs before customers can order. The last two are ours to do. */
export const MISSING_TO_OPEN: Readonly<Record<string, string>> = {
  license: "a license that holds on that day",
  tax_account: "its account at the tax office",
  phone: "a phone number for customers",
  agreement: "the signed agreement",
  coffee: "a coffee on sale",
  pickup_or_shipping: "pickup or shipping",
  tax_rate: "the sales tax of its town",
  our_look: "our look",
};
export const missingInWords = (missing: readonly string[]): string =>
  list(missing.map((m) => MISSING_TO_OPEN[m] ?? m));

/** "Monday, orders until Sunday 6:00 pm" */
export const roastDayInWords = (d: {
  readonly weekday: number;
  readonly everyWeeks: number;
  readonly closes: { readonly daysBefore: number; readonly at: number };
}): string => {
  const closesOn = weekdayLong((((d.weekday - d.closes.daysBefore) % 7) + 7) % 7);
  return `${d.everyWeeks === 2 ? "Every other " : ""}${weekdayLong(d.weekday)}, orders until ${closesOn} ${clock(d.closes.at)}`;
};

/** "20 / 10 / 0": a first order, every one after, and their own customers. */
export const ratesShort = (p: {
  readonly first: number;
  readonly repeat: number;
  readonly own: number;
}): string => [p.first, p.repeat, p.own].map((bps) => percent(bps).replace("%", "")).join(" / ");

/** What counts now and what comes after it, in one or two sentences. */
export function planSays(
  p: {
    readonly name: string;
    readonly from: string | null;
    readonly until: string | null;
    readonly next: { readonly on: string; readonly name: string } | null;
  } | null,
  o: { readonly isOpen: boolean; readonly signedBy: string | null; readonly today: string },
): string {
  if (!p) return "It has not signed yet. What it reads before it signs is the plan of today.";
  const when = (on: string) => (on.slice(0, 4) === o.today.slice(0, 4) ? monthDay(on) : monthDayYear(on));
  const first = o.isOpen
    ? `Now: ${p.name}${p.until ? `, until ${when(p.until)}` : ""}.`
    : `${o.signedBy ? o.signedBy.split(" ")[0] : "The owner"} signed this: ${p.name}${
        p.from && p.until ? `, ${when(p.from)} to ${when(p.until)}` : ""
      }.`;
  const then = p.next ? ` From ${when(p.next.on)}: ${p.next.name}. The owner hears it 30 days before.` : "";
  return `${first}${then}`;
}

export const onTime = (bps: number | null): string =>
  bps === null ? "" : percent(Math.round(bps / 100) * 100);
export const leavesOn = (on: string, today: string): string => sentence(`until ${day(on, today)}`);

const OUNCE = 28.349523125;
/** "12 oz (340 g)", "2 lb (907 g)": what stands on a bag. A size that has another name, like "Sample", stays as it is. */
export function bothWeights(size: string): string {
  const m = /^(\d+(?:\.\d+)?)\s*(oz|lb|lbs)$/i.exec(size.trim());
  if (!m?.[1] || !m[2]) return size;
  const grams = Number(m[1]) * (m[2].toLowerCase() === "oz" ? OUNCE : OUNCE * 16);
  return `${size.trim()} (${Math.round(grams)} g)`;
}
