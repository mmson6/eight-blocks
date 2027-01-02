import { NOT_NOW_DAYS } from "@eightblocks/core/live";
import {
  count,
  dollars,
  goesOn,
  list,
  longDay,
  monthDay,
  monthName,
  newWord,
  numberWord,
  percent,
  sentence,
  span,
  usd,
  weekdayName,
} from "./base";
import { problemInText } from "./orders";

// The owner's numbers in words (Web 15 to 18, and the emails about them). An amount in a sentence is in whole dollars.

type Day = string;

/** "$1,007" of cents, without the cents. Below zero with a sign: "−$212". */
export const whole = (cents: number): string => dollars(Math.round(cents / 100));
/** "about $430": to ten dollars, because nobody knows it better. */
export const roughly = (cents: number): string => dollars(Math.round(cents / 1000) * 10);

export const PLACE_NAMES = {
  eightblocks: "Eight Blocks",
  website: "Your website",
  counter: "Counter",
  wholesale: "Wholesale",
} as const;
/** Days for which nobody told us what a place sold. */
export type Gaps = readonly { readonly place: string; readonly days: number }[];
export const daysWithout = (gaps: Gaps): string =>
  list(gaps.map(({ place, days }) => count(days, `${place} day`)));
/** A return that was filed, and its sales have changed since. */
export function afterFiling(
  p: { readonly from: Day; readonly until: Day },
  since: { readonly sold: number; readonly tax: number },
) {
  const [sold, tax] = [whole(Math.abs(since.sold)), whole(Math.abs(since.tax))];
  const isLess = since.sold < 0 || since.tax < 0;
  return {
    title: `After you filed ${period(p.from, p.until)}, ${sold} ${isLess ? "fell away" : "more came in"}`,
    text: `The form that you sent does not know it: its tax would be ${since.tax === 0 ? "the same" : `${tax} ${isLess ? "less" : "more"}`}. Ask your accountant how to tell the state.`,
  };
}

export const placeName = (place: string): string => PLACE_NAMES[place as keyof typeof PLACE_NAMES] ?? place;
/** Within a sentence: "your counter" */
export const placeInText = (place: string): string =>
  place === "wholesale" ? "wholesale" : place === "website" ? "your website" : "your counter";
/** "your website’s sales", "the counter’s sales" */
export const placeSales = (place: string): string =>
  place === "website"
    ? "your website’s sales"
    : place === "counter"
      ? "your counter’s sales"
      : place === "drinks"
        ? "what your drinks brought"
        : "your wholesale";

export const COSTS = {
  green: "Green coffee",
  bags_labels: "Bags and labels",
  postage: "Postage",
  postage_own: "Postage you paid",
  fees: "Card fees and commission",
  rent: "Rent",
  wages: "Wages",
  power_gas: "Power and gas",
  repairs: "Repairs",
  software: "Website and software",
  phone_internet: "Phone and internet",
  cleaning: "Cleaning and waste",
  accountant: "Accountant",
  insurance: "Insurance",
  license: "Licenses",
  equipment: "A machine that lasts for years",
  marketing: "Marketing",
  other: "Something else",
  loan_interest: "Interest on a loan",
  loan_payback: "Paying back a loan",
  owner_pay: "Your own pay",
  sales_tax: "Sales tax",
  income_tax: "Income tax",
} as const;
export const costName = (kind: string): string =>
  COSTS[kind as keyof typeof COSTS] ?? sentence(newWord(kind));

/** The name of a cost in the middle of a sentence: "rent", "your own pay". "ComEd" and "Google Workspace" stay as they are. */
export const costInLine = (name: string): string => (/^\p{Lu}\P{Lu}*$/u.test(name) ? goesOn(name) : name);

/** What a payout is for: "2 orders", "2 orders and invoices that businesses paid". A week can bring only what is left of an older one. */
export function payoutFor(p: { readonly orders: number; readonly businessesCents: number }): string {
  const parts = [
    ...(p.orders > 0 ? [count(p.orders, "order")] : []),
    ...(p.businessesCents !== 0 ? ["invoices that businesses paid"] : []),
  ];
  return parts.length > 0 ? list(parts) : "corrections of older weeks";
}
/** What came on top of a payout or was taken off. */
export const PAYOUT_LINES = {
  refund: "Refund for a mistake of yours",
  new_bag: "New bag in place of a wrong one",
  label: "Label you printed",
  label_back: "Label that nobody used",
  postage: "Postage a customer paid",
  invoice: "Invoice a business paid here, less our part",
  correction: "Correction",
} as const;

export const EVERY = {
  week: "Every week",
  month: "Every month",
  quarter: "Every three months",
  year: "Every year",
} as const;
export const every = (e: string): string => EVERY[e as keyof typeof EVERY] ?? e;

/** "January to March 2027", "March 2027", "all of 2026" */
export function period(from: Day, until: Day): string {
  const year = until.slice(0, 4);
  if (from.slice(0, 7) === until.slice(0, 7)) return `${monthName(from)} ${year}`;
  if (from.slice(5, 7) === "01" && until.slice(5, 7) === "12") return `all of ${year}`;
  return `${monthName(from)} to ${monthName(until)} ${year}`;
}
/** The same without the year: "January to March". Whoever files once a year reads which one: "all of 2026". */
export const periodShort = (from: Day, until: Day): string =>
  period(from, until).replace(/^(?!all of )(.*) \d{4}$/, "$1");

/** "by Monday" for the next six days, else "by Apr 28". Never a day that has passed. */
export function by(on: Day, today: Day): string {
  const days = Math.round((Date.parse(on) - Date.parse(today)) / 86_400_000);
  if (days <= 0) return "today";
  if (days === 1) return "by tomorrow";
  return days < 7 ? `by ${weekdayName(on)}` : `by ${monthDay(on)}`;
}
const dueOn = (on: Day, today: Day): string => {
  const text = by(on, today);
  return text === "today" ? "today" : text === "by tomorrow" ? "tomorrow" : text.replace(/^by /, "on ");
};

export interface StepLots {
  readonly name: string;
  readonly bags: number;
}
/** What core and the contracts call `NamedStep`: only the parts that a sentence needs. */
export type StepForWords = {
  readonly about: string;
  readonly due: Day | null;
  readonly worthCents: number | null;
} & (
  | {
      readonly kind: "order_green";
      readonly supplier: string | null;
      readonly supplierId: string | null;
      readonly lots: readonly (StepLots & { readonly id: string })[];
      readonly runsOutOn: Day | null;
      readonly leadDays: number;
      readonly cents: number;
    }
  | {
      readonly kind: "sales_tax";
      readonly from: Day;
      readonly until: Day;
      readonly cents: number;
      readonly gaps: Gaps;
    }
  | { readonly kind: "income_tax"; readonly from: Day; readonly until: Day; readonly cents: number }
  | { readonly kind: "tax_rate"; readonly town: string; readonly rateBps: number; readonly from: Day }
  | { readonly kind: "license" }
  | {
      readonly kind: "page_date";
      readonly coffeeId: string;
      readonly name: string;
      readonly pageSays: Day | null;
      readonly endsOn: Day;
    }
  | { readonly kind: "cash_tight"; readonly on: Day; readonly cents: number; readonly floor: number }
  | {
      readonly kind: "renewal";
      readonly costId: string;
      readonly name: string;
      readonly cents: number;
      readonly on: Day;
    }
  | { readonly kind: "season"; readonly what: string; readonly on: Day }
  | {
      readonly kind: "batch_loss";
      readonly coffeeId: string;
      readonly name: string;
      readonly on: Day;
      readonly lossBps: number;
      readonly usualBps: number;
    }
  | { readonly kind: "problem_pattern"; readonly problem: string; readonly count: number }
  | { readonly kind: "quiet_regulars"; readonly count: number }
  | {
      readonly kind: "raise_price";
      readonly coffeeId: string;
      readonly name: string;
      readonly shareBps: number;
      readonly canLose: number | null;
    }
  | { readonly kind: "menu_order"; readonly names: readonly string[] }
  | {
      readonly kind: "two_pound";
      readonly coffeeId: string;
      readonly name: string;
      readonly hasSize: boolean;
    }
  | { readonly kind: "coffee_set"; readonly share: number }
  | {
      readonly kind: "bill_jumped";
      readonly costId: string;
      readonly name: string;
      readonly cents: number;
      readonly usual: number;
      readonly on: Day;
    }
  | { readonly kind: "make_it_exact"; readonly guess: "shop" | "loss" | "mix"; readonly name: string | null }
);

export interface StepWords {
  readonly title: string;
  readonly text: string;
  readonly button: string;
  /** The page that does it, after the address of the shop. */
  readonly to: string;
  /** The quiet answer beside the button. */
  readonly quiet: string;
  readonly answer: "done" | "not_now";
  /** What stands there after the quiet answer. */
  readonly after: readonly [string, string];
  /** One line in the Monday email: what, and until when. */
  readonly short: readonly [string, string];
}
const NOT_NOW = `You will not read about it for ${span(NOT_NOW_DAYS)}.`;

export const SEASON_STEPS: Readonly<Record<string, { readonly title: string; readonly text: string }>> = {
  order_bags: {
    title: "Order bags and labels for the holidays",
    text: "Printers need longer in the fall. Six weeks before December they should stand on your shelf.",
  },
  order_green: {
    title: "Order green for the holidays",
    text: "The eight weeks before Christmas take more than any others.",
  },
  gift_set: {
    title: "Put your gift set on the page",
    text: "People look for presents from the first days of November.",
  },
  more_roast_days: {
    title: "You need another roast day",
    text: "At last year’s pace your roaster is full from this week on.",
  },
  last_roast: {
    title: "Say when the last roast before Christmas is",
    text: "Boxes from a later one arrive after the 24th.",
  },
  week_off: {
    title: "Take the week off",
    text: "Hardly anything was left in the week after Christmas last year.",
  },
};

const done = (quiet: string, after: readonly [string, string]) => ({
  quiet,
  after,
  answer: "done" as const,
});
const later = (name: string) => ({
  quiet: "Not now",
  after: [`${name}, not now`, NOT_NOW] as const,
  answer: "not_now" as const,
});

/** One entry for each kind of step. */
const STEPS: {
  readonly [K in StepForWords["kind"]]: (s: Extract<StepForWords, { kind: K }>, today: Day) => StepWords;
} = {
  order_green: (s, today) => {
    const names = list(s.lots.map((l) => l.name));
    const until = by(s.due ?? today, today);
    const [lot] = s.lots;
    const bags =
      s.lots.length === 1 && lot
        ? `${sentence(numberWord(lot.bags))} ${lot.bags === 1 ? "bag costs" : "bags cost"}`
        : `${list(s.lots.map((l) => `${l.bags} of ${l.name}`))} cost`;
    const cost = s.cents > 0 ? ` ${bags} ${whole(s.cents)}.` : "";
    return {
      title: `Order ${names} ${until}`,
      text: `${s.runsOutOn ? `At this pace ${s.lots.length === 1 ? "it" : lot?.name} runs out on ${monthDay(s.runsOutOn)}, and your importer needs ${count(s.leadDays, "day")}.` : `Your importer needs ${count(s.leadDays, "day")}.`}${cost}`,
      button: "See the order",
      to: `/ahead/green/order?${s.supplierId ? `supplier=${s.supplierId}` : `lot=${lot?.id ?? ""}`}`,
      ...done("I ordered it", [
        `${names} ${s.lots.length === 1 ? "is" : "are"} ordered`,
        "We ask for the pounds and the price when it should have arrived.",
      ]),
      short: [`Order ${names}`, until.charAt(0).toUpperCase() + until.slice(1)],
    };
  },
  sales_tax: (s, today) => ({
    title: `Sales tax is due ${dueOn(s.due ?? today, today)}`,
    text: `${whole(s.cents)} for ${periodShort(s.from, s.until)}. ${s.gaps.length > 0 ? `The sheet is filled in but for ${daysWithout(s.gaps)}.` : "The sheet is filled in."}`,
    button: "Open the sheet",
    to: `/tax?from=${s.from}`,
    ...done("I filed it", ["Sales tax is filed", "Write down the day and the number the state gave you."]),
    short: [`Sales tax, ${whole(s.cents)}`, `Due ${dueOn(s.due ?? today, today).replace(/^on /, "")}`],
  }),
  income_tax: (s, today) => ({
    title: `Income tax is due ${dueOn(s.due ?? today, today)}`,
    text: `About ${whole(s.cents)} for ${periodShort(s.from, s.until)}, from the part you chose.`,
    button: "Look at it",
    to: "/tax/income",
    ...done("I paid it", ["Income tax is paid", "Write down what you paid, so the cash plan knows."]),
    short: [`Income tax, about ${whole(s.cents)}`, `Due ${dueOn(s.due ?? today, today).replace(/^on /, "")}`],
  }),
  tax_rate: (s) => ({
    title: `Coffee is taxed at ${percent(s.rateBps)} from ${monthDay(s.from)}`,
    text: `That is the new rate in ${s.town}. Here it changes by itself. Tell your register and your own website.`,
    button: "See your tax",
    to: "/tax",
    ...done("I did that", ["The new rate is in", "Here it changes by itself on that day."]),
    short: [`New sales tax in ${s.town}`, `From ${monthDay(s.from)}`],
  }),
  license: (s, today) => ({
    title: `Your food license ends ${s.due && s.due < today ? `on ${monthDay(s.due)}` : dueOn(s.due ?? today, today)}`,
    text: "Send us the new one, or the receipt of its renewal. Without it new orders have to wait.",
    button: "Send it",
    to: "/open/business",
    ...done("I sent it", ["The license is on its way", "We look at it within one working day."]),
    short: ["Your food license ends", s.due ? monthDay(s.due) : ""],
  }),
  page_date: (s) => ({
    title: s.pageSays
      ? `${s.name} ends earlier than your page says`
      : `Your page does not say that ${s.name} ends`,
    text: `${s.pageSays ? `Your page says ${monthDay(s.pageSays)}. ` : ""}The beans last until ${monthDay(s.endsOn)}, and the importer has none left.`,
    button: s.pageSays ? "Change the date" : "Say so",
    to: `/coffees/${s.coffeeId}`,
    ...later(s.name),
    short: [`${s.name} ends on ${monthDay(s.endsOn)}`, "Change your page"],
  }),
  cash_tight: (s) => ({
    title: `The bank gets tight on ${monthDay(s.on)}`,
    text:
      s.cents < 0
        ? `You are about ${whole(-s.cents)} short that day, if nothing changes.`
        : `About ${whole(s.cents)} is left that day. You never want less than ${whole(s.floor)}.`,
    button: "See the cash plan",
    to: "/ahead/cash",
    ...later("The bank"),
    short: [`The bank on ${monthDay(s.on)}`, `About ${whole(s.cents)}`],
  }),
  renewal: (s) => ({
    title: `${s.name} renews on ${monthDay(s.on)}`,
    text: `${whole(s.cents)} at once. Ask for a second offer now, it is the only time you can change.`,
    button: "See the cost",
    to: "/costs/regular",
    ...later(s.name),
    short: [`${s.name} renews`, monthDay(s.on)],
  }),
  season: (s) => {
    const w = SEASON_STEPS[s.what] ?? { title: s.what, text: "" };
    return {
      title: w.title,
      text: w.text,
      button: "See the season",
      to: "/ahead/seasons",
      ...later("This date"),
      short: [w.title, monthDay(s.on)],
    };
  },
  batch_loss: (s) => ({
    title: `One batch of ${s.name} lost ${percent(s.lossBps)}`,
    text: `On ${longDay(s.on)}. Usually it loses ${percent(s.usualBps)}. Once is an accident. Write down why, if you know.`,
    button: "See the log",
    to: `/roasts/log?coffee=${s.coffeeId}`,
    ...later("That batch"),
    short: [`${s.name} lost ${percent(s.lossBps)}`, "See the log"],
  }),
  problem_pattern: (s) => ({
    title: `${count(s.count, "time")} the same mistake`,
    text: `“${problemInText(s.problem)}”, in six months. ${s.worthCents ? `That costs you about ${roughly(s.worthCents)} a month.` : ""}`.trim(),
    button: "See the pattern",
    to: "/problems/pattern",
    ...later("This one"),
    short: ["The same mistake again", "See the pattern"],
  }),
  quiet_regulars: (s) => ({
    title: `${count(s.count, "regular")} ${s.count === 1 ? "has" : "have"} gone quiet`,
    text: `They bought often, and twice their usual time has passed.${s.worthCents ? ` Their bags left you about ${roughly(s.worthCents)} a month.` : ""}`,
    button: "See who",
    to: "/review/customers",
    ...later("The regulars"),
    short: [`${count(s.count, "regular")} gone quiet`, "See who"],
  }),
  raise_price: (s) => ({
    title: `Try $1 more for ${s.name}`,
    text: `Only ${Math.round(s.shareBps / 100)}¢ of its dollar stays with you, less than with any other coffee.${s.canLose ? ` You could lose ${s.canLose} of 100 bags and still keep the same.` : ""}`,
    button: "Try it out",
    to: "/ahead/what-if",
    ...later(s.name),
    short: [`$1 more for ${s.name}`, "Try it out"],
  }),
  menu_order: (s) => ({
    title: `Put ${list(s.names)} first on your page`,
    text: "These two leave you the most, and people buy what they see first.",
    button: "Change the order",
    to: "/coffees",
    ...later("The order"),
    short: [`${list(s.names)} first`, "Change the order"],
  }),
  two_pound: (s) => ({
    title: s.hasSize ? `Show the 2 lb bag of ${s.name}` : `Sell ${s.name} in 2 lb, too`,
    text: s.hasSize
      ? "On your own website one in eight takes it. Here almost nobody has seen it."
      : "It is your best seller, and it comes in one size only. One box, one label, more coffee in it.",
    button: s.hasSize ? "See its sizes" : "Add the size",
    to: `/coffees/${s.coffeeId}`,
    ...later("The bigger bag"),
    short: [`${s.name} in 2 lb`, s.hasSize ? "See its sizes" : "Add the size"],
  }),
  coffee_set: (s) => ({
    title: "Offer a set of three",
    text: `Of 100 people who buy once, ${s.share} come back within eight weeks. Whoever tries three coffees has found one they like.`,
    button: "Make a set",
    to: "/coffees/sets",
    ...later("The set"),
    short: ["A set of three coffees", "Make a set"],
  }),
  bill_jumped: (s) => ({
    title: `${s.name} went up by ${Math.round((s.cents / Math.max(1, s.usual) - 1) * 100)}%`,
    text: `${usd(s.cents)} in ${monthName(s.on)}, ${usd(s.usual)} on average. Look at how many days the bill is for.`,
    button: "See the cost",
    to: "/costs/regular",
    ...later(s.name),
    short: [`${s.name} went up`, whole(s.cents)],
  }),
  make_it_exact: (s) =>
    s.guess === "loss"
      ? {
          title: `Weigh one batch${s.name ? ` of ${s.name}` : ""}`,
          text: "What the roaster takes is still a guess. Two weights make it yours.",
          button: "Weigh a batch",
          to: "/roasts/weigh",
          ...later("The scale"),
          short: ["Weigh one batch", "Make it exact"],
        }
      : s.guess === "shop"
        ? {
            title: "Add your last bills",
            text: "Rent, power, and wages are typed once and may be off. Three real bills are better.",
            button: "Take a photo",
            to: "/costs/receipt",
            ...later("The bills"),
            short: ["Add your last bills", "Make it exact"],
          }
        : {
            title: "Send the file instead of one number",
            text: "A single number does not say which coffees you sold, so we take the usual mix.",
            button: "Upload a file",
            to: "/review/files/new",
            ...later("The file"),
            short: ["Send a file", "Make it exact"],
          },
};
export const stepWords = (s: StepForWords, today: Day): StepWords =>
  (STEPS[s.kind] as (s: StepForWords, today: Day) => StepWords)(s, today);

/** What stands in a calendar, without any amount. */
export function calendarWords(d: { readonly what: string; readonly name: string }): string {
  switch (d.what) {
    case "order":
      return `Order green: ${d.name}`;
    case "ends":
      return `${d.name} ends`;
    case "sales_tax":
      return "Sales tax is due";
    case "income_tax":
      return "Income tax is due";
    case "cost":
      return `${d.name} leaves the bank`;
    default:
      return d.name;
  }
}
/** "Mon, Apr 5 to Sun, Apr 11" is too long for a chart: "Apr 5 to 11". */
export const weekName = (from: Day, until: Day): string =>
  from.slice(0, 7) === until.slice(0, 7)
    ? `${monthDay(from)} to ${Number(until.slice(8))}`
    : `${monthDay(from)} to ${monthDay(until)}`;

interface Changed {
  readonly dollars: number;
  readonly parts: readonly { readonly what: string; readonly dollars: number }[];
}
const IN_TEXT: Readonly<Record<string, string>> = {
  eightblocks: "Eight Blocks",
  website: "your website",
  counter: "the counter",
  wholesale: "wholesale",
  drinks: "drinks",
};
/** "$47 more than the week before, mostly from the counter." Only the largest reason, the rest stands in the review. */
export function keptBefore({ dollars: n, parts }: Changed): string {
  if (n === 0) return "As much as in the week before.";
  const isMore = n > 0;
  const [main] = parts
    .filter((p) => p.dollars !== 0 && p.dollars > 0 === isMore)
    .sort((a, b) => Math.abs(b.dollars) - Math.abs(a.dollars));
  const place = main ? IN_TEXT[main.what] : undefined;
  const why = !main
    ? ""
    : place
      ? isMore
        ? `, mostly from ${place}`
        : `, mostly because ${place} brought less`
      : main.what === "shop"
        ? `, mostly because the shop cost ${isMore ? "less" : "more"}`
        : main.what === "not_sold"
          ? `, mostly because ${isMore ? "less" : "more"} coffee was given away`
          : `, mostly because ${isMore ? "less" : "more"} was paid once`;
  return `${dollars(Math.abs(n))} ${isMore ? "more" : "less"} than the week before${why}.`;
}
