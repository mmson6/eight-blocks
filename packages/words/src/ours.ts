import {
  bagOf,
  NOTICE_DAYS,
  type OrderNow,
  type OrderPlace,
  placeOf,
  REPORTS_COUNT_DAYS,
  type ReportForUs,
} from "@eightblocks/core/live";
import {
  count,
  day,
  dayAndTime,
  dayAt,
  days,
  firstName,
  list,
  longDay,
  numberWord,
  ordinal,
  percent,
  sentence,
  shortShop,
  time,
  usd,
  weekdayLong,
  when,
} from "./base";
import { GIFT_NOTES } from "./gifts";
import { whoTapped } from "./history";
import { PROBLEMS_AT_SHOP } from "./orders";
import { type Says, say } from "./says";

// Sentences for our own pages (Web group 10). The server sends ids, kinds and numbers, never a sentence.

/** "35 min", "2 hours", "3 days" */
export function howLong(from: Date | string, until: Date | string): string {
  const minutes = Math.max(1, Math.round((new Date(until).getTime() - new Date(from).getTime()) / 60_000));
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.round(minutes / 60);
  return hours < 48 ? count(hours, "hour") : count(Math.round(hours / 24), "day");
}

/** "Today, 11:05 am", "Yesterday, 5:02 pm", "Mon, Apr 12, 9:10 am" */
export function lately(at: Date | string, timeZone: string, today: string): string {
  const on = dayAt(at, timeZone);
  if (on === today) return `Today, ${time(at, timeZone)}`;
  if (when(today, on) === "tomorrow") return `Yesterday, ${time(at, timeZone)}`;
  return dayAndTime(at, timeZone, today);
}
/** The same inside a sentence: "today, 11:05 am", "Mon, Apr 12, 9:10 am" */
export const latelyInText = (at: Date | string, timeZone: string, today: string): string =>
  lately(at, timeZone, today).replace(/^(Today|Yesterday)/, (word) => word.toLowerCase());

export const PAYMENT_STATES = {
  problem: "Problem",
  new: "New",
  roasting: "Roasting",
  ready: "Ready",
  shipped: "Shipped",
  done: "Done",
  refunded: "Refunded",
  cancelled: "Cancelled",
} as const;

/** What went wrong, from our side: about somebody, not to them. */
const PROBLEMS_FOR_US: Readonly<Record<string, string>> = {
  ...PROBLEMS_AT_SHOP,
  came_back_address: "The box came back, the address was wrong",
  came_back_carrier: "The box came back",
  not_my_taste: "Not to their taste",
  charged_twice: "Charged twice",
  refund_missing: "A refund did not arrive",
  discount_missing: "The discount was missing",
};
export const problemForUs = (kind: string): string =>
  PROBLEMS_FOR_US[kind] ?? sentence(kind.replaceAll("_", " "));
const inText = (kind: string): string => {
  const words = problemForUs(kind);
  return words.charAt(0).toLowerCase() + words.slice(1);
};

/** What a claim leans on. */
export const PROOFS: Readonly<Record<string, string>> = {
  email_code: "A code to the public email",
  phone_code: "A call to the public number",
  email_link: "The button in our email",
  in_person: "They want us to come by",
  website_word: "Our word on their website",
  instagram: "A message from their Instagram",
  license: "A license to compare",
};

export const CONCERNS: Readonly<Record<string, string>> = {
  food_safety: "Food safety",
  false_date: "The roast date is not true",
  identity: "They are not who they say",
  other: "Something else",
};
export const PAGE_REPORTS: Readonly<Record<string, string>> = {
  facts: "The hours, address, or phone",
  closed_for_good: "Closed for good",
  does_not_roast: "They do not roast there",
  old_price: "A price is old",
  remove_my_page: "They want the page removed",
};

export interface NeedInWords {
  readonly title: string;
  readonly sub: string;
  readonly button: string;
}
interface NeedLike {
  readonly kind: string;
  readonly name: string | null;
  readonly number: string | null;
  readonly what: string | null;
  readonly cents: number | null;
  readonly count: number | null;
  readonly since: string | null;
  readonly until: string | null;
  readonly timeZone: string;
}

/** What nearly every one of them says. Empty: there is none. */
interface Around {
  readonly shop: string;
  readonly waits: string;
  readonly until: string;
  readonly money: string;
  readonly today: string;
  readonly now: Date;
}
const line = (...parts: string[]): string => sentence(parts.filter(Boolean).join(", "));
const NEEDS: Readonly<Record<string, (n: NeedLike, around: Around) => NeedInWords>> = {
  batch: (n, { shop, waits }) => ({
    title: `${n.what} by ${shop}: nobody should drink it`,
    sub: line("nobody has told the customers yet", waits),
    button: "Open",
  }),
  call: (n, { waits }) => ({
    title: `Call the customer of ${n.number}`,
    sub: line(problemForUs(n.what ?? ""), n.name ?? "", waits),
    button: "Open",
  }),
  books: (n) => ({
    title: "Our books and Stripe differ",
    sub: `${count(n.count ?? 0, "line")}. The payouts have stopped until one of us has looked`,
    button: "Look",
  }),
  mistakes: (n, { now }) => ({
    title:
      n.count === 1
        ? "Something of ours broke"
        : `${sentence(numberWord(n.count ?? 0))} things of ours broke`,
    sub: line(n.what ?? "", n.since ? `first ${howLong(n.since, now)} ago` : ""),
    button: "Look",
  }),
  dispute: (n, { waits, until, money }) => ({
    title: `The customer of ${n.number} went to the bank`,
    sub: line(money, until ? `send proof by ${until}` : waits),
    button: "Decide",
  }),
  refund_back: (n, { waits, money }) => ({
    title: `${money} for ${n.number} came back to us`,
    sub: line("the card is closed. Pay it another way", waits),
    button: "Open",
  }),
  report: (n, { waits, money }) => {
    const again = (n.count ?? 1) > 1 ? `, the ${ordinal(n.count ?? 1)} one from this customer` : "";
    return {
      title: `${problemForUs(n.what ?? "")}${again}`,
      sub: line(`order ${n.number}`, money, waits),
      button: "Decide",
    };
  },
  unpaid_invoice: (n, { money, today }) => ({
    title: `${n.name} has not paid ${n.number}`,
    sub: line(
      money,
      n.since ? `due ${day(dayAt(n.since, n.timeZone), today)}` : "",
      "they cannot order until it is paid",
    ),
    button: "Look",
  }),
  late_order: (n, { shop, today }) => {
    const ships = n.what === "shipping";
    // A box had the whole day. Its time is the end of that day.
    const due = n.since && (ships ? new Date(new Date(n.since).getTime() - 1) : n.since);
    const kept = n.until && latelyInText(n.until, n.timeZone, today);
    return {
      title: ships ? `${shop} did not ship ${n.number} in time` : `${shop} missed “ready” on ${n.number}`,
      sub: line(
        due ? `due ${ships ? day(dayAt(due, n.timeZone), today) : dayAndTime(due, n.timeZone, today)}` : "",
        kept ? `${ships ? "with USPS" : "marked ready"} ${kept}` : ships ? "still there" : "not ready yet",
      ),
      button: "Look",
    };
  },
  claim: (n, { waits }) => ({
    title: `Claim: ${n.name}`,
    sub: line(PROOFS[n.what ?? ""] ?? "a person decides", waits),
    button: "Check",
  }),
  opening: (n, { waits, today }) => ({
    title: `${n.name} finished set-up`,
    sub: n.until ? `Wants to open ${day(dayAt(n.until, n.timeZone), today)}` : line(waits),
    button: "Approve",
  }),
  license: (n, { waits }) => ({
    title: `${n.name}: a license to look at`,
    sub: line(waits),
    button: "Check",
  }),
  page_change: (n, { waits }) => ({
    title: `${n.name}: another ${n.what === "phone" ? "phone number" : n.what}`,
    sub: line(n.count ? "it is on the page already" : "the page is new, so we look first", waits),
    button: "Check",
  }),
  removal: (n, { waits }) => ({
    title: `${n.name} wants its page removed`,
    sub: line(waits),
    button: "Check",
  }),
  suggestion: (n, { waits }) => ({
    title: `Not listed yet: ${n.name}`,
    sub: line(n.what ?? "", waits),
    button: "Look",
  }),
  concern: (n, { waits }) => ({
    title: `A concern about ${n.name}`,
    sub: line(CONCERNS[n.what ?? ""] ?? "", waits),
    button: "Read",
  }),
  disagreement: (n, { shop, waits, money }) => ({
    title: `${shop} does not agree about ${n.number}`,
    sub: line(inText(n.what ?? ""), money, waits),
    button: "Decide",
  }),
  boxes: (n, { until, money }) => ({
    title: `${count(n.count ?? 0, "claim")} to send to USPS`,
    sub: line(money ? `${money} to get back` : "", until ? `the first until ${until}` : ""),
    button: "Open",
  }),
  tax_towns: (n) => ({
    title: "Look up the sales tax",
    sub: `${n.what}. Towns change their rates on January 1 and July 1`,
    button: "Open",
  }),
  look: (n, { today }) => ({
    title: `${n.name} lets us look at its numbers`,
    sub: n.until ? `Until ${dayAndTime(n.until, n.timeZone, today)}` : "",
    button: "Look",
  }),
};

/** One thing that waits for one of us, as two lines and a button (Web 10.1). */
export function need(n: NeedLike, now: Date): NeedInWords {
  const today = dayAt(now, n.timeZone);
  const waits = n.since ? `waiting ${howLong(n.since, now)}` : "";
  const says = NEEDS[n.kind];
  if (!says) return { title: n.name ?? n.number ?? "", sub: line(waits), button: "Open" };
  return says(n, {
    shop: shortShop(n.name ?? ""),
    waits,
    until: n.until ? dayAndTime(n.until, n.timeZone, today) : "",
    money: n.cents === null ? "" : usd(n.cents),
    today,
    now,
  });
}

export const REFUND_WHY = {
  shop_mistake: "Roastery’s mistake: wrong or missing item",
  carrier: "Carrier lost or damaged it",
  cancelled: "Cancelled before the cutoff",
  taste: "Taste",
  other: "Something else",
} as const;

/** What an email was, for the history of a payment. */
export const EMAILS: Readonly<Record<string, string>> = {
  receipt: "Receipt",
  just_roasted: "“Just roasted”",
  ready: "“Ready for pickup”",
  picked_up: "“Picked up. Not you?”",
  still_waiting: "“Still waiting for you”",
  last_day: "“Last day for pickup”",
  shipped: "“Shipped”",
  delivered: "“Delivered”",
  refund: "Refund",
  order_cancelled: "“Cancelled”",
  order_changed: "“Order changed”",
  roast_moved: "“The roast moved”",
  cannot_make: "“They cannot make it”",
  not_ready: "“Not ready yet”",
  box_late: "“Your box is late”",
  box_back: "“Your box came back”",
  friend_picks_up: "The code for a friend",
  find_order: "Link to the order",
  report_got: "“We got your report”",
  problem_solved: "“Sorted”",
  said_no: "Our no, with the reason",
  bag_found: "“Your bag was found”",
  do_not_drink: "“Please do not drink it”",
  batch_not_right: "“This batch was not right”",
  our_answer: "Our answer",
  line_from_shop: "A line from the shop",
  shop_new_order: "“New order”",
  shop_problem: "“A problem”",
  shop_question: "“A question”",
  did_you_roast: "“Did you roast today?”",
  nobody_came: "“Nobody came”",
  card_dispute: "“Card dispute”",
  both_sides_read: "“We read both sides”",
  buy_it_again: "“Would you buy it again?”",
  was_it_all_right: "“Was it all right?”",
  gift_ask: "“You were sent coffee”",
  gift_shipped: "“Your gift is on its way”",
  gift_over: "“No answer, so your money is back”",
  gift_unreachable: "“Our email to your friend came back”",
};

const STEPS: Readonly<Record<string, string>> = {
  scheduled: "Orders for its roast are closed",
  changed: "Changed",
  moved: "The roast moved",
  roasted: "Roasted",
  ready: "Ready on the shelf",
  hold_extended: "More days on the shelf",
  handed_over: "Picked up",
  label_printed: "Label printed",
  label_cancelled: "Label cancelled",
  second_box: "The cancelled label was used, too",
  shipped: "With USPS",
  late: "The box is late",
  returned: "The box came back",
  reshipped: "Sent again",
  delivered: "Delivered",
  expired: "Nobody came in time",
  cancelled: "Cancelled",
  problem_reported: "Problem reported",
  problem_decided: "Problem decided",
  undone: "Undone",
  shop_asked: "We asked the shop",
  shop_answered: "The shop answered",
  batch_stopped: "Its roast was stopped",
  batch_choice: "They chose, after the stop",
};
const HANDED: Readonly<Record<string, string>> = {
  name: "by name",
  code: "with the code",
  qr: "with the QR code",
};

export interface HappenedLike {
  readonly what: string;
  readonly by: string | null;
  readonly detail: string | null;
  readonly cents: number | null;
}
/** One line of "What happened" (Web 10.3). */
export function happened(h: HappenedLike): string {
  if (h.what === "paid") return `Paid ${usd(h.cents ?? 0)}${h.detail ? ` with ${cardInText(h.detail)}` : ""}`;
  if (h.what === "refund") return `${usd(h.cents ?? 0)} sent back${h.by ? `, by ${h.by}` : ""}`;
  if (h.what === "refund_back") return `${usd(h.cents ?? 0)} came back to us. The card is closed`;
  if (h.what === "refund_other_way")
    return `${usd(h.cents ?? 0)} paid another way${h.by ? `, by ${h.by}` : ""}: ${h.detail ?? ""}`;
  if (h.what === "email" || h.what === "email_bounced") {
    const name = EMAILS[h.detail ?? ""] ?? `Email “${(h.detail ?? "").replaceAll("_", " ")}”`;
    const to = h.by ? ` to ${h.by}` : "";
    return h.what === "email" ? `${name} sent${to}` : `${name}${to} came back. The address does not work`;
  }
  const step = GIFT_NOTES[h.detail ?? ""] ?? STEPS[h.what] ?? sentence(h.what.replaceAll("_", " "));
  const how = h.detail && HANDED[h.detail] ? `, ${HANDED[h.detail]}` : "";
  const about = h.what === "problem_reported" && h.detail ? `: ${inText(h.detail)}` : "";
  const who = h.by === "customer" ? " by the customer" : h.by ? ` by ${h.by}` : "";
  return `${step}${about}${how}${who}`;
}
/** "visa 6411" → "Visa ending 6411" */
export const cardInText = (card: string): string => {
  const [brand = "", last4 = ""] = card.split(" ");
  const NAMES: Readonly<Record<string, string>> = { amex: "Amex", mastercard: "Mastercard" };
  return `${NAMES[brand] ?? sentence(brand)}${last4 ? ` ending ${last4}` : ""}`;
};

interface FeeLike {
  readonly shop: { readonly name: string };
  readonly paidCents: number;
  readonly discountCents: number;
  readonly newBagFor: string | null;
  readonly fee: {
    readonly acquisition: string;
    readonly seq: string;
    readonly plan: string;
    readonly bps: number;
    readonly keepCents: number;
  };
}
/** "First order at Blue Door, brought by Eight Blocks, early partner, 20%. We paid $3.00 of it, so we keep $1.40." */
export function whyThisFee(o: FeeLike): string {
  if (o.newBagFor) return `A new bag for ${o.newBagFor}. Free, so there is no commission.`;
  const shop = shortShop(o.shop.name);
  const brought = o.fee.acquisition === "roastery" ? "brought by the shop" : "brought by Eight Blocks";
  const first = o.fee.seq === "first" ? `First order at ${shop}` : "Repeat order";
  const plan = `${o.fee.plan.charAt(0).toLowerCase()}${o.fee.plan.slice(1)} plan`;
  const paid = o.discountCents > 0 ? ` We paid ${usd(o.discountCents)} of it, so ` : " ";
  const keep =
    o.fee.keepCents < 0
      ? `it costs us ${usd(-o.fee.keepCents)}.`
      : `${o.discountCents > 0 ? "we" : "We"} keep ${usd(o.fee.keepCents)}.`;
  return `${first}, ${brought}, ${plan}, ${percent(o.fee.bps)}.${paid}${keep}`;
}

interface AheadLike {
  readonly state: OrderNow<Date | string>;
  readonly get: string;
  readonly roastOn: string | null;
  readonly pickupFrom: string | null;
  readonly arrives: { readonly from: string; readonly until: string } | null;
  readonly timeZone: string;
}
/** What comes next for an order that is not over: "Roasts", "Fri, Apr 16". null: nothing is left to happen. */
export function whatIsNext(
  o: AheadLike,
  today: string,
): { readonly name: string; readonly when: string } | null {
  const place = placeOf(o.state);
  switch (place.is) {
    case "from_the_shelf":
      return { name: o.get === "pickup" ? "Goes on the shelf" : "Ships", when: "" };
    case "waits_for_address":
    case "in_a_roast":
      return {
        name: o.get === "pickup" ? "Roasts" : "Roasts and ships",
        when: o.roastOn ? day(o.roastOn, today) : "",
      };
    case "roasted":
    case "came_back":
      return o.get === "pickup"
        ? { name: "Ready for pickup", when: o.pickupFrom ? dayAndTime(o.pickupFrom, o.timeZone, today) : "" }
        : { name: "Ships", when: "" };
    case "ready":
      return { name: "Waits for its customer", when: "" };
    case "on_its_way":
    case "late_in_the_mail":
      return { name: "Arrives", when: o.arrives ? days(o.arrives.from, o.arrives.until) : "" };
    default:
      return null;
  }
}

const isNew = () => "New";
const isAway = () => "On its way";
const isDone = () => "Done";
const nobodyCame = () => "Nobody came";
const STANDS: Says<OrderPlace<Date | string>, [], string> = {
  waits_for_address: isNew,
  from_the_shelf: isNew,
  in_a_roast: ({ isOpen }) => (isOpen ? "New" : "In a roast"),
  roasted: () => "Roasted",
  came_back: () => "Came back",
  ready: () => "Ready",
  stays_in_shop: () => "Stopped",
  on_its_way: isAway,
  late_in_the_mail: isAway,
  goes_back: isAway,
  given_up: isAway,
  with_them: isDone,
  never_had_it: isDone,
  left_all_the_same: isDone,
  still_there: nobodyCame,
  given_away: nobodyCame,
  cancelled: () => "Cancelled",
  refunded: () => "Refunded",
};
/** One word about an order, for us. */
export const howItStands = (o: Pick<AheadLike, "state">): string => say(STANDS, placeOf(o.state));

// ---- Ready answers (Web 10.26) ------------------------------------------------------------------------

/** What a ready answer can hold in braces. It is filled in from the order somebody writes about. */
export const ANSWER_FIELDS = {
  name: "Their first name",
  order: "The number of the order",
  coffee: "What they bought",
  shop: "The roastery",
  ready: "“is ready Wed, Apr 21, 10:00 am”, or “arrives Apr 19 to 20”",
  roasts: "The day of the roast",
  until: "The last day the shop holds it",
} as const;
export type AnswerField = keyof typeof ANSWER_FIELDS;

interface KnownLike {
  readonly number: string;
  readonly coffee: string;
  readonly shop: string;
  readonly state: OrderNow<Date | string>;
  readonly get: string;
  readonly roastOn: string | null;
  readonly pickupFrom: string | null;
  readonly holdUntil: string | null;
  readonly arrives: { readonly from: string; readonly until: string } | null;
}
function readyWords(o: KnownLike, timeZone: string, today: string): string | undefined {
  if (o.get === "shipping") return o.arrives ? `arrives ${days(o.arrives.from, o.arrives.until)}` : undefined;
  if (placeOf(o.state).is === "ready") return "is ready for you now";
  return o.pickupFrom ? `is ready ${dayAndTime(o.pickupFrom, timeZone, today)}` : undefined;
}

/** A ready answer with the facts of one order in it. What we do not know stays in braces, so nobody overlooks it. */
export function fillAnswer(
  body: string,
  letter: { readonly name: string; readonly timeZone: string; readonly today: string },
  order: KnownLike | undefined,
): string {
  const facts: Readonly<Record<AnswerField, string | null | undefined>> = {
    name: letter.name.includes("@") ? "" : firstName(letter.name),
    order: order?.number,
    coffee: order?.coffee,
    shop: order && shortShop(order.shop),
    ready: order && readyWords(order, letter.timeZone, letter.today),
    roasts: order?.roastOn && day(order.roastOn, letter.today),
    until: order?.holdUntil && day(order.holdUntil, letter.today),
  };
  return body
    .replace(
      /\{(\w+)\}/g,
      (all, field: string) => facts[field as AnswerField] || (field === "name" ? "" : all),
    )
    .replace(/^Hi ,/, "Hi,");
}
/** The braces that are still in a text: "{ready}". It cannot go out like that. */
export const gapsIn = (text: string): string[] => text.match(/\{\w+\}/g) ?? [];

/** "Guji Hambela, roasts Tue, Apr 20, ready Wed, Apr 21, 10:00 am. Blue Door is closed Mondays and Tuesdays." */
export function knowFirst(
  o: KnownLike & { readonly closedOn: readonly number[] },
  timeZone: string,
  today: string,
): string {
  const shop = shortShop(o.shop);
  const place = placeOf(o.state);
  const isReady = place.is === "ready";
  // Nobody has said that it was roasted.
  const isLate = place.is === "in_a_roast" && place.isOver;
  const roast = isLate ? "was to roast" : bagOf(o.state) === "to_come" ? "roasts" : "roasted";
  const line = [
    o.coffee,
    o.roastOn ? `${roast} ${day(o.roastOn, today)}` : null,
    o.get === "shipping"
      ? o.arrives && `arrives ${days(o.arrives.from, o.arrives.until)}`
      : o.pickupFrom && !isReady
        ? `ready ${dayAndTime(o.pickupFrom, timeZone, today)}`
        : isReady
          ? "on the shelf"
          : null,
    o.get === "pickup" && o.holdUntil ? `held until ${day(o.holdUntil, today)}` : null,
  ];
  const closed =
    o.get === "pickup" && o.closedOn.length > 0 && o.closedOn.length < 7
      ? ` ${shop} is closed ${list(o.closedOn.map((d) => `${weekdayLong(d)}s`))}.`
      : "";
  return `${sentence(line.filter(Boolean).join(", "))}.${closed}`;
}

// ---- Problems (Web 10.5, 10.6, 10.24, 10.25) ------------------------------------------------------------

export const PAYERS: Readonly<Record<string, string>> = {
  roastery: "The roastery",
  platform: "We",
  carrier: "The mail",
  customer: "The customer",
  nobody: "Nobody",
};

const WANTS: Readonly<Record<string, string>> = {
  new_bag: "New bag",
  refund: "Refund",
  ship_again: "Send it again",
  more_days: "More days",
  answer: "An answer",
};
/** "Refund $18.32" */
export const asksFor = (o: { readonly wants: string; readonly cents: number }): string =>
  `${WANTS[o.wants] ?? o.wants}${o.wants === "refund" && o.cents > 0 ? ` ${usd(o.cents)}` : ""}`;

const PROBLEM_NOW: Says<ReportForUs<string>, [], string> = {
  tries_tip: () => "They try a tip",
  needs_photo: () => "The customer answers",
  asks_shop: () => "The shop answers",
  with_us: ({ isSecond }) => (isSecond ? "Look again" : "Decide"),
  we_call: () => "Call them",
  they_choose: () => "The customer chooses",
  solved: () => "Solved",
  disagreed: () => "The shop disagrees",
  said_no: () => "We said no",
  closed: () => "Over",
};
/** Whose turn it is, or how it ended. Once they have something for it, that is who paid. */
export const whoseTurn = (p: {
  readonly state: ReportForUs<string>;
  readonly pays: string | null;
}): string =>
  p.state.is === "solved" && p.state.given !== "nothing" && p.pays
    ? `${PAYERS[p.pays]} paid`
    : say(PROBLEM_NOW, p.state);

/** Why the rule left it to a person. */
export const WHY_PERSON: Readonly<Record<string, string>> = {
  safety: "Safety. Somebody calls, whatever the amount",
  above_limit: "More than the rule may give by itself",
  many_reports: `Several reports from this customer in ${REPORTS_COUNT_DAYS} days`,
  second_bag: "The new bag was wrong too",
  asked_again: "They asked us to look again",
  shop_says_no: "The shop remembers it another way",
  other: "The rule could not decide it",
};

export const SHOP_ANSWERS: Readonly<Record<string, string>> = {
  mixed_up: "“We mixed them up”",
  still_here: "“The bag is still here”",
  was_here: "“It was them, I remember”",
  no_answer: "No answer in time",
};

/** What a bank says was wrong, in the words of its customer. */
const BANK_REASONS: Readonly<Record<string, string>> = {
  product_not_received: "I never got it",
  fraudulent: "I did not buy this",
  unrecognized: "I do not know this charge",
  duplicate: "I was charged twice",
  product_unacceptable: "It was not what I bought",
  credit_not_processed: "I was promised my money back",
  incorrect_account_details: "The account was wrong",
};
export const bankReason = (reason: string): string => BANK_REASONS[reason] ?? "No reason given";

export const PROOF: Readonly<Record<"strong" | "fair" | "weak", string>> = {
  strong: "Strong. The code or the mail speaks for us",
  fair: "Fair. A code would have been stronger",
  weak: "Weak. There is little to show",
};

/** "Answering pays off if we win about 4 of 10 like it, or more" */
export const worthAnswering = (share: number): string =>
  `Answering pays off if we win about ${Math.min(10, Math.max(1, Math.round(share * 10)))} of 10 like it, or more`;

const BY_WHAT: Readonly<Record<string, string>> = {
  code: "with the code",
  qr: "with the QR code",
  name: "by name",
};
export const handedHow = (how: string | null): string => (how ? (BY_WHAT[how] ?? "") : "");

interface BankOrderLike {
  readonly number: string;
  readonly shop: string;
  readonly timeZone: string;
  readonly get: string;
  readonly bags: readonly string[];
  readonly refundedCents: number;
  readonly pickupAt: string | null;
  readonly handedOver: {
    readonly at: string;
    readonly by: string | null;
    readonly how: string | null;
  } | null;
  readonly toldAt: string | null;
  readonly saidNotMe: boolean;
  readonly shipped: {
    readonly to: string;
    readonly carrier: string;
    readonly trackingNumber: string;
    readonly at: string | null;
    readonly deliveredAt: string | null;
  } | null;
  readonly openReport: boolean;
}
export interface BankCaseLike {
  readonly number: string;
  readonly paidAt: string;
  readonly cents: number;
  readonly card: string | null;
  readonly customer: { readonly name: string | null; readonly email: string | null };
  readonly orders: readonly BankOrderLike[];
}

/** "Wednesday, April 21, 2027 at 10:42 am" */
const inFull = (at: string, timeZone: string): string => {
  const on = dayAt(at, timeZone);
  return `${longDay(on)}, ${on.slice(0, 4)} at ${time(at, timeZone)}`;
};
const HOW_IN_FULL: Readonly<Record<string, string>> = {
  code: "after the customer showed the code of the order",
  qr: "after scanning the QR code of the order on the customer’s phone",
  name: "after the customer gave the name on the order",
};

const whoWorksThere = (by: string): string => {
  const who = whoTapped(by);
  return who === by ? `${by}, who works there,` : who;
};
function bankOrder(o: BankOrderLike, email: string | null): string {
  const lines = [`Order ${o.number}: ${o.bags.join("; ")}, from ${o.shop}.`];
  if (o.handedOver) {
    const by = o.handedOver.by ? `${whoWorksThere(o.handedOver.by)} handed it over` : "It was handed over";
    const how = o.handedOver.how ? ` ${HOW_IN_FULL[o.handedOver.how] ?? ""}` : "";
    lines.push(
      `The customer picked it up in person${o.pickupAt ? ` at ${o.pickupAt}` : ""} on ${inFull(o.handedOver.at, o.timeZone)}. ${by}${how}.`,
    );
  }
  if (o.toldAt && !o.saidNotMe) {
    lines.push(
      `At ${time(o.toldAt, o.timeZone)} we told the customer by email${email ? ` (${email})` : ""} that the order had been picked up, with a button to say “That was not me”. Nobody has used it.`,
    );
  }
  if (o.shipped) {
    const sent = o.shipped.at ? ` on ${inFull(o.shipped.at, o.timeZone)}` : "";
    lines.push(
      `It was sent with ${o.shipped.carrier}${sent} to ${o.shipped.to}. Tracking number ${o.shipped.trackingNumber}.`,
    );
    if (o.shipped.deliveredAt) {
      lines.push(
        `${o.shipped.carrier} reports it as delivered on ${inFull(o.shipped.deliveredAt, o.timeZone)}.`,
      );
    }
  }
  if (o.refundedCents > 0) lines.push(`We have already refunded ${usd(o.refundedCents)} of this order.`);
  if (!o.openReport) lines.push("The customer has no open complaint with us about it.");
  return lines.join(" ");
}
/** Our one answer to a bank, as a first version for whoever sends it. Only facts that we have written down. */
export function bankAnswer(d: BankCaseLike): string {
  const zone = d.orders[0]?.timeZone ?? "UTC";
  const who = d.customer.name ?? "The customer";
  return [
    `${who} paid ${usd(d.cents)} on ${inFull(d.paidAt, zone)}${d.card ? ` with ${cardInText(d.card)}` : ""} on our website for freshly roasted coffee. The payment is ${d.number}.`,
    ...d.orders.map((o) => bankOrder(o, d.customer.email)),
  ].join("\n\n");
}

/** What one of us did about a stopped roast, or noted. */
export function stopStep(d: {
  readonly what: string;
  readonly who: string | null;
  readonly by: string;
}): string {
  const by = firstName(d.by);
  if (d.what === "called") {
    if (d.who === "authority") return "The health department knows";
    return `${by} called ${d.who === "customer" ? "who found it" : "the roastery"}`;
  }
  return (
    {
      batch_told: `${by} told everybody who has a bag`,
      batch_reopened: `${by} put it back on sale`,
      batch_closed: `${by} closed it`,
    }[d.what] ?? sentence(d.what.replaceAll("_", " "))
  );
}
export const SHOP_STEPS: Readonly<Record<string, string>> = {
  shelf: "The bags are off the shelf",
  cafes: "The cafés know",
  own_website: "The people from its website know",
  counter_sign: "The sign is on the door",
  written_down: "The roastery wrote down what happened",
};

/** Why a change that we announce cannot begin on the day that one of us has chosen (`mayBegin` in core). null: it can, and something else is wrong. */
export function whyNotThatDay(
  d: { readonly why?: unknown; readonly firstDay?: unknown; readonly lastDay?: unknown },
  today: string,
): string | null {
  if (d.why === "notice")
    return `The first day can be ${day(String(d.firstDay), today)}, ${NOTICE_DAYS} days after our letters.`;
  return d.why === "too_far"
    ? `The first day can be ${day(String(d.lastDay), today)} at the latest. So long we know who had our letter.`
    : null;
}
