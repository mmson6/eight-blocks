import {
  clock,
  count,
  day,
  dayAt,
  list,
  monthDay,
  monthName,
  newWord,
  numberWord,
  percentShort,
  price,
  sentence,
  stateName,
  weekdayLong,
  weekdayShort,
} from "./base";

type Day = string;

// Businesses that buy 5 lb bags (Web 13.4 to 13.14, docs/WHOLESALE.md).

/** One bag has five pounds. The rule itself is `BAG_LB` in core, and a test compares both. */
export const POUNDS_OF_A_BAG = 5;
export const inPounds = (bags: number): string => `${bags * POUNDS_OF_A_BAG} lb`;
/** "5 lb × 2": what stands on a list when somebody has to pack it. */
export const bagsOf = (bags: number): string => `${POUNDS_OF_A_BAG} lb × ${bags}`;
/** "25 lb House Espresso, 10 lb Brazil Cerrado" */
export const poundsList = (lines: readonly { readonly name: string; readonly bags: number }[]): string =>
  lines.map((l) => `${inPounds(l.bags)} ${l.name}`).join(", ");
export const poundsAll = (lines: readonly { readonly bags: number }[]): string =>
  inPounds(lines.reduce((n, l) => n + l.bags, 0));

export const COMPANY_KINDS = {
  office: "Office",
  cafe: "Cafe",
  shop: "Shop",
  restaurant: "Restaurant",
} as const;
export const companyKind = (kind: string, drinkers: number | null = null): string => {
  const name = COMPANY_KINDS[kind as keyof typeof COMPANY_KINDS] ?? sentence(newWord(kind));
  return drinkers ? `${name}, ${count(drinkers, "coffee drinker")}` : name;
};

/** "Once a month", "30 days after delivery" */
export const howTheyPay = (pays: string, days: number | null): string =>
  pays === "delivery" ? `${count(days ?? 0, "day")} after delivery` : "Once a month";
/** The same with whom it goes to, where somebody chooses. */
export const PAYS_SAYS = {
  here: "Once a month, through us",
  month: "Once a month, to you",
  delivery: "After each delivery, to you",
} as const;

const every = (weeks: number): string => (weeks === 1 ? "a week" : `every ${weeks} weeks`);
/** "5 lb every 2 weeks", "35 lb a week". Several rhythms are one number for a week. */
export function usually(usual: readonly { readonly pounds: number; readonly everyWeeks: number }[]): string {
  const [first] = usual;
  if (!first) return "";
  if (usual.every((u) => u.everyWeeks === first.everyWeeks))
    return `${usual.reduce((n, u) => n + u.pounds, 0)} lb ${every(first.everyWeeks)}`;
  const week = usual.reduce((n, u) => n + u.pounds / u.everyWeeks, 0);
  return `About ${Math.round(week)} lb a week`;
}
/** "5 lb every 2 weeks": the start that we suggest (Web 13.9). */
export const startAmount = (s: { readonly bags: number; readonly everyWeeks: number }): string =>
  `${inPounds(s.bags)} ${every(s.everyWeeks)}`;
/** "About 120 cups, one a day for everybody. From $58 at two roasters near you." */
export function startSays(
  s: { readonly cups: number; readonly fromCents: number | null; readonly roasters: number },
  isOffice: boolean,
): string {
  const cups = `About ${s.cups} cups${isOffice ? ", one a workday for everybody" : " in a bag"}.`;
  if (s.fromCents === null || s.roasters === 0) return `${cups} No roaster near you supplies businesses yet.`;
  return `${cups} From ${price(s.fromCents)} at ${s.roasters === 1 ? "one roaster" : `${numberWord(s.roasters)} roasters`} near you.`;
}
/** "Illinois resale certificate (CRT-61)": the paper of whoever sells the coffee on. */
export const resalePaper = (region: string, form: string | null): string =>
  `${stateName(region)} resale certificate${form ? ` (${form.replace(/^Form /, "")})` : ""}`;

/** "Every two weeks, on Thursday" */
export const rhythmOn = (weeks: number, weekday: number): string =>
  `${weeks === 1 ? "Every week" : `Every ${numberWord(weeks)} weeks`}, on ${weekdayLong(weekday)}`;

/** "Blue Door delivers Fri, Apr 23", "Cedar & Sons ships Fri, Apr 16" */
export const whoLeaves = (shop: string, way: string, on: Day, today: Day): string =>
  way === "delivery"
    ? `${shop} delivers ${day(on, today)}`
    : way === "shipping"
      ? `${shop} ships ${day(on, today)}`
      : `${shop} has it ready ${day(on, today)}`;
/** "arrives Fri, Apr 23", "ships Fri, Apr 16", "ready Fri, Apr 23" */
export const leavesSays = (way: string, on: Day, today: Day): string =>
  `${way === "delivery" ? "arrives" : way === "shipping" ? "ships" : "ready"} ${day(on, today)}`;
/** "Delivered Fri, Apr 23" */
export const wentOutSays = (way: string, at: string, timeZone: string, today: Day): string =>
  `${way === "delivery" ? "Delivered" : way === "shipping" ? "Shipped" : "Picked up"} ${day(dayAt(at, timeZone), today)}`;
/** "Within 3 miles", "USPS", "Pickup only" */
export const deliversSays = (way: string | null, miles: number | null): string =>
  way === "delivery"
    ? `Within ${count(miles ?? 0, "mile")}`
    : way === "shipping"
      ? "USPS"
      : way === "pickup"
        ? "Pickup only"
        : "Too far for them";
/** "Day before, 6:00 pm", or "Thu, 6:00 pm" when they roast on one day of the week. */
export function closesSays(
  closes: { readonly daysBefore: number; readonly minutes: number },
  roasts: readonly number[],
): string {
  const at = clock(closes.minutes);
  const [only, more] = roasts;
  if (only !== undefined && more === undefined)
    return `${weekdayShort((only - closes.daysBefore + 7) % 7)}, ${at}`;
  if (closes.daysBefore === 0) return `Same day, ${at}`;
  return closes.daysBefore === 1 ? `Day before, ${at}` : `${closes.daysBefore} days before, ${at}`;
}

/** "10% in the first 12 months, then 5%" */
export const ratesSay = (r: {
  readonly firstBps: number;
  readonly laterBps: number;
  readonly firstMonths: number;
}): string =>
  r.firstMonths === 0 || r.firstBps === r.laterBps
    ? percentShort(r.laterBps)
    : `${percentShort(r.firstBps)} in the first ${count(r.firstMonths, "month")}, then ${percentShort(r.laterBps)}`;

/** "April 2027", "April 2027, so far", "Delivery of Apr 2" */
export function billName(b: {
  readonly month: string | null;
  readonly status: string;
  readonly issuedOn: Day | null;
}): string {
  if (b.month === null) return b.issuedOn ? `Delivery of ${monthDay(b.issuedOn)}` : "One delivery";
  const name = `${monthName(`${b.month}-01`, "0000-01-01")}`;
  return b.status === "open" ? `${name}, so far` : name;
}
/** What stands beside a bill. */
export function billState(b: { readonly status: string; readonly late: number }): string {
  if (b.status === "paid") return "Paid";
  if (b.status === "on_its_way") return "Transfer on its way";
  return b.late > 0 ? `${count(b.late, "day")} late` : "Open";
}
export const PAID_WITH: Readonly<Record<string, string>> = {
  card: "by card",
  bank: "by bank transfer",
  outside: "to the roaster",
};
/** "0.8%, $5 at most" */
export const bankFeeSays = (b: { readonly rateBps: number; readonly mostCents: number }): string =>
  `${percentShort(b.rateBps)}, $${b.mostCents / 100} at most`;

/** What the button says when the bags leave the shop. */
export const WENT_OUT: Readonly<Record<"delivery" | "shipping" | "pickup", string>> = {
  delivery: "It went out",
  shipping: "It is shipped",
  pickup: "They have it",
};

/** Why an order ended, when nobody wrote words of their own. */
const ENDED: Readonly<Record<string, string>> = {
  no_answer: "The roaster did not answer in time.",
  no_roast: "There is no roast for it.",
  shop_away: "The roaster takes a break.",
  sold_out: "The coffee is sold out.",
  gone: "The coffee is not for sale anymore.",
  batch_stopped: "Its roast was stopped, and the coffee stays there.",
  closed: "The account at this roaster is closed.",
};
export const whyEnded = (because: string | null): string | null =>
  because === null ? null : (ENDED[because] ?? `“${because}”`);

/** A roast was stopped, as far as an order of a café has bags of it. */
interface StoppedBags {
  readonly kind: "quality" | "safety";
  readonly coffee: string;
  readonly roastedOn: Day;
}
/** A café has it, and would sell it on by the cup. */
export const stopServing = (
  s: StoppedBags,
  today: Day,
): { readonly title: string; readonly text: string } => ({
  title: s.kind === "safety" ? `Do not serve the ${s.coffee}` : `Please put the ${s.coffee} aside`,
  text: `It is about the one roasted ${day(s.roastedOn, today)}. The date is on the bag.`,
});
/** The bags are still in the shop, and nobody has told the café yet. */
export function keepItHere(o: {
  readonly stopped: readonly StoppedBags[];
  readonly company: string;
  /** Something else is in this order. */
  readonly hasRest: boolean;
  readonly today: Day;
}): { readonly title: string; readonly text: string } {
  const what = sentence(list(o.stopped.map((s) => `the ${s.coffee} roasted ${day(s.roastedOn, o.today)}`)));
  return {
    title: "Keep it here",
    text: [
      `${what} ${o.stopped.length === 1 ? "was" : "were"} stopped.`,
      ...(o.stopped.some((s) => s.kind === "safety") ? ["Nobody should drink it."] : []),
      `We tell ${o.company}, and take it out of this order.`,
      ...(o.hasRest ? ["Then the rest can go."] : []),
    ].join(" "),
  };
}
/** "10 lb of House Espresso is not in it: the roast of Thu, Apr 22 was stopped." */
export const takenOut = (
  t: { readonly coffee: string; readonly bags: number; readonly roastedOn: Day },
  today: Day,
): string =>
  `${inPounds(t.bags)} of ${t.coffee} is not in it: the roast of ${day(t.roastedOn, today)} was stopped.`;

/** Before somebody stops a roast: who has it, and who still waits for it. */
export function cafesBefore(o: { readonly has: readonly string[]; readonly all: readonly string[] }): {
  readonly title: string;
  readonly text: string;
} {
  const waits = o.all.filter((name) => !o.has.includes(name));
  const what = `What ${list(waits)} ${waits.length === 1 ? "has" : "have"} ordered stays here, and we tell them.`;
  return o.has.length > 0
    ? {
        title: `${list(o.has)} ${o.has.length === 1 ? "has" : "have"} it`,
        text: `Call them first: they pour it all day. It comes off their invoice by itself.${waits.length > 0 ? ` ${what}` : ""}`,
      }
    : {
        title: `${list(waits)} ${waits.length === 1 ? "waits" : "wait"} for it`,
        text: "It stays here, and comes out of their order. We tell them.",
      };
}

/** The same on a list: "House Espresso was stopped" */
export const wasStopped = (coffees: readonly string[]): string =>
  `${sentence(list([...new Set(coffees)]))} ${new Set(coffees).size === 1 ? "was" : "were"} stopped`;
export const keepHere = (coffees: readonly string[]): string => `Keep it here. ${wasStopped(coffees)}`;

/** What is in a regular order and cannot be ordered now. Null: everything can. */
export function missingNow(o: {
  readonly soldOut: readonly string[];
  readonly over: readonly string[];
}): string | null {
  const is = (names: readonly string[]) => (names.length === 1 ? "is" : "are");
  const says = [
    ...(o.soldOut.length > 0
      ? [`${list(o.soldOut)} ${is(o.soldOut)} sold out at the moment, and left out until it comes back.`]
      : []),
    ...(o.over.length > 0 ? [`${list(o.over)} ${is(o.over)} not for sale anymore.`] : []),
  ];
  return says.length > 0 ? says.join(" ") : null;
}

/** What stands beside an order, for the company. */
export function businessOrderState(o: {
  readonly status: string;
  readonly kind: string;
  readonly getsThere: string;
  readonly goesOutOn: Day | null;
  readonly outAt: string | null;
  readonly timeZone: string;
  readonly today: Day;
}): string {
  if (o.status === "asked") return "Waits for their yes";
  if (o.status === "declined") return "They said no";
  if (o.status === "cancelled") return "Called off";
  if (o.status === "out" && o.outAt) return wentOutSays(o.getsThere, o.outAt, o.timeZone, o.today);
  if (!o.goesOutOn) return "Ordered";
  // Nobody at the roaster has said that it left. Maybe it did.
  if (o.goesOutOn < o.today) return `Was due ${day(o.goesOutOn, o.today)}`;
  return sentence(leavesSays(o.getsThere, o.goesOutOn, o.today));
}

/** The same for the roaster: "Goes out Fri, Apr 23", "Delivered Fri, Apr 9". */
export function shopOrderState(o: {
  readonly status: string;
  readonly getsThere: string;
  readonly goesOutOn: Day | null;
  readonly outAt: string | null;
  readonly timeZone: string;
  readonly today: Day;
}): string {
  if (o.status === "asked") return "Waits for your answer";
  if (o.status === "declined") return "You said no";
  if (o.status === "cancelled") return "Called off";
  if (o.status === "out" && o.outAt) return wentOutSays(o.getsThere, o.outAt, o.timeZone, o.today);
  if (!o.goesOutOn) return "Waits for a roast";
  if (o.goesOutOn < o.today) return `Was due ${day(o.goesOutOn, o.today)}`;
  return `${o.getsThere === "pickup" ? "Ready" : "Goes out"} ${day(o.goesOutOn, o.today)}`;
}
/** How bags for a business get there, for the roaster. */
export const GETS_THERE: Readonly<Record<string, string>> = {
  delivery: "You bring it",
  shipping: "You ship it",
  pickup: "They pick it up",
};

export const ORDER_KINDS: Readonly<Record<string, string>> = {
  order: "Order",
  regular: "Regular order",
  event: "Event",
  sample: "Free sample",
};
/** One bag of 12 oz, for nothing. */
export const SAMPLE_SAYS = "One 12 oz bag, free";

/** "Gallery opening, Sat, May 1, 120 people" */
export const eventSays = (e: { readonly on: Day; readonly people: number | null }, today: Day): string =>
  list([day(e.on, today), ...(e.people ? [count(e.people, "person", "people")] : [])], "for");
