import {
  count,
  list,
  monthDay,
  monthDayYear,
  percent,
  phoneNumber,
  sentence,
  stateName,
  taxPercent,
  usd,
} from "./base";
import { cityRuleSays } from "./cities";
import { ratesShort } from "./shops";

// What one of us did, as a sentence (Web 10.17, and the history on 10.8). The log holds a word, ids and numbers.

export interface LogLineLike {
  readonly what: string;
  readonly before: Readonly<Record<string, unknown>> | null;
  readonly after: Readonly<Record<string, unknown>> | null;
}

const PLANS: Readonly<Record<string, string>> = {
  partner: "Early partner",
  standard: "Standard",
  friend_trial: "Trial, free",
};
export const planInWords = (code: unknown): string =>
  PLANS[String(code)] ?? sentence(String(code).replaceAll("_", " "));
const WHO_CAN: Readonly<Record<string, string>> = {
  everything: "may do everything",
  answer_customers: "answers customers",
};
/** The fields of a listing, in the words of its form. */
const FIELDS: Readonly<Record<string, string>> = {
  name: "name",
  street: "street",
  town: "town",
  postalCode: "ZIP code",
  area: "part of the city",
  phone: "phone",
  website: "website",
  instagram: "Instagram",
  contactEmail: "public email",
  hours: "hours",
  prices: "prices",
  freeShippingFrom: "free shipping",
  sellsOnline: "what it sells online",
  pickup: "pickup",
  roastNote: "roast days",
  sourceNote: "our source",
  ourNote: "our note",
};
const text = (value: unknown): string => (value === null || value === undefined ? "" : String(value));
const cents = (value: unknown): string => (typeof value === "number" ? usd(value) : "");
const comma = (...parts: readonly (string | null | undefined | false)[]): string =>
  parts.filter(Boolean).join(", ");
const until = (day: unknown): string => (day ? ` until ${monthDayYear(text(day))}` : "");

/** What can be switched off, as its line on 10.22 is called. */
export const SWITCHES = {
  take_orders: "Take new orders",
  take_payments: "Take card payments",
  send_payouts: "Send Friday’s payouts",
  send_messages: "Send emails and notices",
  first_order_discount: "First-order discount",
} as const;

/** What a line of the log is about: "Tall Grass Roasters", "EB-1042", "Sales tax, Evanston". */
export function logAbout(o: {
  readonly kind: string;
  readonly id: string;
  readonly name: string | null;
}): string {
  const byName = o.name ?? sentence(o.id.replaceAll(/[-_]/g, " "));
  switch (o.kind) {
    case "order":
      return o.id;
    case "customer":
      return o.name ?? "An account that is gone";
    case "batch":
      return `A stopped roast${o.name ? `, ${o.name}` : ""}`;
    case "dispute":
      return `A dispute${o.name ? `, ${o.name}` : ""}`;
    case "box":
      return `A lost box, ${o.id}`;
    case "plan":
      return `Fee plan ${byName}`;
    case "discount":
      return o.id === "points" ? "Points" : "First-order discount";
    case "agreement":
      return "The agreement";
    case "terms":
      return "Terms and privacy";
    case "tax_rate":
      return `Sales tax, ${o.name ?? o.id.split("/").at(-1)}`;
    case "market":
      return o.id === "mail" ? "Days without mail" : byName;
    case "books":
      return `The books of ${monthDay(o.id)}`;
    case "answer":
      return "Ready answers";
    case "switch":
      return (
        SWITCHES[o.id as keyof typeof SWITCHES] ??
        (o.id === "banner" ? "Message on every page" : "Oldest app version")
      );
    default:
      return byName;
  }
}

/** "20 / 10 / 0": a first order, every one after, and their own customers. */
const ratesOf = (r: Readonly<Record<string, unknown>>): string =>
  ratesShort({ first: Number(r.first ?? 0), repeat: Number(r.repeat ?? 0), own: Number(r.own ?? 0) });

type Details = Readonly<Record<string, unknown>>;
/** `a`: what was written down after it. `b`: what it was before. */
type Says = string | ((a: Details, b: Details) => string);

const withCents = (words: string) => (a: Details) => comma(words, cents(a.cents));
const withPerson = (words: string) => (a: Details) => comma(words, text(a.person));
const on = (day: unknown): string => monthDay(text(day));
const people = (n: unknown): string => count(Number(n), "person", "people");

const ABOUT_SHOPS: Readonly<Record<string, Says>> = {
  opening_yes: "we said yes, it opens on its day",
  opening_no: "something has to change before it opens",
  license_yes: (a) => `license checked${a.validUntil ? `, holds${until(a.validUntil)}` : ""}`,
  license_no: "license not taken",
  plan_set: (a) => {
    const days = a.from && `from ${on(a.from)}${a.until ? ` to ${on(a.until)}` : ""}`;
    return `fee plan set to ${comma(planInWords(a.plan), days ? text(days) : null)}`;
  },
  orders_held: "new orders stopped",
  orders_released: "new orders again",
  shop_closed: (a) => (a.atOnce ? "ended at once" : `we gave notice, last day ${on(a.lastOrderOn)}`),
  shop_stays: "we took our notice back",
  shop_back: "came back, with its page",
  page_freed: "page taken back, it is nobody’s again",
  looked_at_numbers: "looked at its numbers",
  prepared: (a) => `we were there on ${on(a.visitedOn)} and type it in`,
  prepared_sent: (a) => comma(`sent to ${text(a.person)} to check`, text(a.to)),
  prepared_deleted: "what we had typed in is deleted",
};

const HOW: Readonly<Record<string, string>> = {
  email: "we wrote an email",
  call: "we called",
  visit: "we came by",
  instagram: "we wrote on Instagram",
};
const fieldIs = (answer: string) => (a: Details) => {
  const [field = "", value] = Object.entries(a)[0] ?? [];
  return field === "phone"
    ? `new phone number ${answer}: ${phoneNumber(text(value))}`
    : `new ${field} ${answer}: ${text(value)}`;
};
const ABOUT_LISTINGS: Readonly<Record<string, Says>> = {
  listing_added: (a) => {
    if (typeof a.added === "number") return `${count(a.added, "listing")} brought in from a file`;
    return a.putBack ? "listing put back" : `listing added${a.isChecked === false ? " as a draft" : ""}`;
  },
  listing_changed: (a) => {
    if ("photo" in a) return a.photo ? "photo added" : "photo taken away";
    const changed = Object.keys(a).filter((k) => k !== "checkedOn");
    const compared = a.checkedOn ? "compared with its website" : null;
    if (changed.length === 0) return compared ?? "saved";
    return comma(`changed ${list(changed.map((k) => FIELDS[k] ?? k))}`, compared);
  },
  listing_removed: "listing taken down",
  contacted: (a) => HOW[text(a.how)] ?? "contacted",
  claim_yes: withPerson("claim approved"),
  claim_no: withPerson("claim refused"),
  change_yes: fieldIs("checked"),
  change_no: fieldIs("not taken"),
  suggestion_yes: "somebody missed it, and it was there already",
  suggestion_no: "not taken into the directory",
  report_done: "a report about its page settled",
  concern_done: "a concern settled",
};

const ABOUT_ORDERS: Readonly<Record<string, Says>> = {
  refunded: withCents("refunded"),
  refund_other_way: withCents("paid another way"),
  report_decided: "a problem decided",
  disagreement_settled: (a) =>
    a.shopWasRight ? comma("the shop was right", cents(a.cents)) : "the shop was not right",
  called: "a call noted",
  batch_told: "told everybody who has a bag of the roast",
  batch_reopened: "roast back on sale",
  batch_closed: "stopped roast closed",
  dispute_answered: withCents("answered the bank"),
  dispute_accepted: withCents("accepted what the bank says"),
  dispute_cost: (a) =>
    a.on === "roastery" ? comma("the shop carries the lost case", cents(a.cents)) : "we carry the lost case",
  box_claimed: withCents("claimed from USPS"),
  box_answered: (a) => (a.cents ? comma("USPS paid", cents(a.cents)) : "USPS said no"),
};

const ABOUT_PEOPLE: Readonly<Record<string, Says>> = {
  points: ({ points }) =>
    Number(points) < 0 ? `${text(-Number(points))} points taken` : `${text(points)} points given`,
  accounts_joined: "two accounts joined",
  signed_out: "signed out everywhere",
  data_sent: "a copy of their data sent",
  account_deleted: "account deleted",
  account_stopped: "account stopped",
  account_resumed: "account may order again",
};

const rate = (bps: unknown): string => percent(Number(bps ?? 0));
const ABOUT_RULES: Readonly<Record<string, Says>> = {
  plan_added: (a) =>
    `new plan, ${rate(a.first)} on a first order, ${rate(a.repeat)} on repeat orders, ${rate(a.own)} on their own customers`,
  plan_changed: (a, b) => {
    if (a.takenBack) return `the higher fee does not come: ${ratesOf(b)} taken back`;
    if (a.deleted) return "plan deleted, nobody ever had it";
    const isSame = a.first === b.first && a.repeat === b.repeat && a.own === b.own;
    const rates = isSame
      ? []
      : [
          `${ratesOf(b)} becomes ${ratesOf(a)}`,
          a.from ? `from ${on(a.from)}` : null,
          Number(a.told) > 0 && `${count(Number(a.told), "shop")} told`,
        ];
    return comma(a.name !== b.name && `renamed to ${text(a.name)}`, ...rates);
  },
  discount: (a, b) => {
    if (a.active === false) return "turned off";
    const amount = !b.amountCents
      ? `turned on, ${cents(a.amountCents)}`
      : a.amountCents !== b.amountCents && `now ${cents(a.amountCents)}`;
    const from = a.from ? `from ${on(a.from)}` : null;
    return comma(amount, from, a.until ? `until ${on(a.until)}` : "with no last day");
  },
  points_rules: (a, b) => {
    if (a.takenBack) return "the new rules do not come, taken back";
    const each = (p: Details) => count(Number(p.perDollar), "point");
    const changed: Readonly<Record<string, string>> = {
      perDollar: `${each(b)} for each dollar becomes ${each(a)}`,
      forADollar: `${text(b.forADollar)} for a dollar becomes ${text(a.forADollar)}`,
      months: `they end after ${text(a.months)} months, not ${text(b.months)}`,
      alsoWithoutFee: a.alsoWithoutFee ? "also where we earn nothing" : "none where we earn nothing",
      alsoWithDiscount: a.alsoWithDiscount ? "also with a discount" : "none with a discount",
      forAFriend: `${text(b.forAFriend)} for a friend becomes ${text(a.forAFriend)}`,
    };
    return comma(
      ...Object.entries(changed).map(([rule, words]) => a[rule] !== b[rule] && words),
      `from ${on(a.startsOn)}`,
      Number(a.told) > 0 && `${people(a.told)} told`,
    );
  },
  agreement_added: (a) =>
    a.takenBack
      ? "the new version does not come, taken back"
      : `new version${a.startsOn ? `, counts from ${monthDayYear(text(a.startsOn))}` : ""}`,
  terms_change: (a) =>
    a.takenBack
      ? "the change does not come, taken back"
      : `new from ${on(a.startsOn)}, ${count(Number(a.told ?? 0), "letter")} sent`,
  tax_rate: (a) =>
    a.checked
      ? "looked up, still the same"
      : `coffee ${taxPercent(Number(a.groceries ?? 0))}, everything else ${taxPercent(Number(a.general ?? 0))}, from ${on(a.validFrom)}`,
  holidays: (a) =>
    a.removed
      ? `${on(a.removed)} has mail after all`
      : `${count(Array.isArray(a.days) ? a.days.length : 0, "day")} without mail typed in`,
  day_excused: (a) =>
    `${on(a.day)} counts for no scorecard, ${a.why === "storm" ? "a storm" : "our servers were down"}`,
  day_counts: (_, b) => `${on(b.day)} counts for the scorecards again`,
};

const ABOUT_CITIES: Readonly<Record<string, Says>> = {
  city_added: "city added",
  city_announced: (a) => (a.on ? "everybody reads “Opening soon”" : "no longer announced"),
  city_changed: (a, b) => {
    if (a.rule) {
      const now = cityRuleSays(text(a.rule), Number(a.value));
      const was = cityRuleSays(text(b.rule), Number(b.value));
      return `“${now.name.replaceAll(/[“”]/g, "")}” was ${was.says}, now ${now.says}`;
    }
    const files = a.taxFiledBy === "eightblocks" ? "we file the sales tax" : "the shops file the sales tax";
    return comma(
      a.name !== undefined && `called ${text(a.name)}`,
      (a.city ?? a.region ?? a.postalCode) !== undefined && "another middle",
      Array.isArray(a.shipsTo) && `ships to ${list(a.shipsTo.map((r) => stateName(text(r))))}`,
      a.taxFiledBy !== undefined && files,
    );
  },
  city_opened: (a) => comma("open for everybody", Number(a.told) > 0 && `${people(a.told)} told`),
};

const ABOUT_US: Readonly<Record<string, Says>> = {
  switch: (a) => {
    if (a.words) return `now says “${text(a.words)}”`;
    if (a.version) return `now ${text(a.version)}`;
    return a.on ? "switched on" : "switched off";
  },
  books_settled: (a) => {
    const amount = Number(a.cents ?? 0);
    const booked = `${cents(Math.abs(amount))} booked as our own ${amount < 0 ? "cost" : "gain"}`;
    return comma("explained", a.booked === true && booked);
  },
  staff_added: (a) => comma("added", WHO_CAN[text(a.can)]),
  staff_changed: (a, b) => (a.can !== b.can && WHO_CAN[text(a.can)]) || "changed",
  staff_removed: "taken off the list",
  passkey: (a) => (a.forgotten ? "passkey forgotten" : a.added ? "passkey added" : "passkey removed"),
  answer_saved: (a) =>
    a.deleted ? "ready answer deleted" : `ready answer saved${a.about ? `: ${text(a.about)}` : ""}`,
};

const SAYS: Readonly<Record<string, Says>> = {
  ...ABOUT_SHOPS,
  ...ABOUT_LISTINGS,
  ...ABOUT_ORDERS,
  ...ABOUT_PEOPLE,
  ...ABOUT_RULES,
  ...ABOUT_CITIES,
  ...ABOUT_US,
};
/** "fee plan set to Early partner, Apr 19 to Oct 18". It follows the name of what it is about, so it begins small. */
export function didWhat({ what, before, after }: LogLineLike): string {
  const says = SAYS[what] ?? what.replaceAll("_", " ");
  return typeof says === "string" ? says : says(after ?? {}, before ?? {});
}
