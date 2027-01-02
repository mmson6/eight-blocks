import { CERTIFICATE_YEARS } from "@eightblocks/core/live";
import * as w from "@eightblocks/words";
import type { Block, Mail, MoneyInMail } from "./render";

// Businesses that buy 5 lb bags (docs/WHOLESALE.md). A company reads what comes, when, what it costs and until when it can change
// it. A roaster reads who asks. None of these sells anything, so none of them can be stopped.

export interface BusinessOrderInMail {
  readonly number: string;
  readonly kind: string;
  readonly lines: readonly { readonly name: string; readonly bags: number; readonly priceCents: number }[];
  readonly coffeeCents: number;
  readonly taxCents: number;
  readonly roastOn: string | null;
  readonly goesOutOn: string | null;
  readonly getsThere: string;
  readonly openUntil: string | null;
  readonly event: { readonly on: string; readonly people: number | null } | null;
  readonly words: string | null;
  readonly shop: string;
  readonly company: string;
  readonly timeZone: string;
  readonly today: string;
  readonly url: string;
}
/** The company of an email and how it gets to its pages. `joined` false: nobody of it has an account here yet. */
export interface CompanyInMail {
  readonly name: string;
  readonly joined: boolean;
  /** The page of its orders, or the invitation. */
  readonly url: string;
}

const why = (company: string): string =>
  `You get this because ${company} orders coffee through Eight Blocks.`;
const total = (o: BusinessOrderInMail): number => o.coffeeCents + o.taxCents;
const bagLines = (o: BusinessOrderInMail): MoneyInMail[] =>
  o.lines.map((l) => ({
    label: `${l.name}, ${w.bagsOf(l.bags)}`,
    amount: l.priceCents === 0 ? "Free" : w.usd(l.priceCents * l.bags),
  }));
const sums = (coffeeAndTax: readonly BusinessOrderInMail[]): MoneyInMail[] => {
  const tax = coffeeAndTax.reduce((n, o) => n + o.taxCents, 0);
  return [
    ...(tax > 0 ? [{ label: "Sales tax", amount: w.usd(tax) }] : []),
    { label: "Total", amount: w.usd(coffeeAndTax.reduce((n, o) => n + total(o), 0)), kind: "total" as const },
  ];
};
const leaves = (o: BusinessOrderInMail): string =>
  o.goesOutOn
    ? `${w.whoLeaves(w.shortShop(o.shop), o.getsThere, o.goesOutOn, o.today)}.`
    : `${w.shortShop(o.shop)} tells you the day.`;
const until = (o: BusinessOrderInMail): string | null =>
  o.openUntil ? `Change it until ${w.dayAndTime(o.openUntil, o.timeZone, o.today)}.` : null;
const texts = (...all: readonly (string | null)[]): Block[] =>
  all.flatMap((text): Block[] => (text ? [{ text }] : []));
/** When each of them leaves. With several, everybody has to know which bags the day belongs to. */
const eachLeaves = (orders: readonly BusinessOrderInMail[]): string[] =>
  orders.length === 1 ? orders.map(leaves) : orders.map((o) => `${w.poundsList(o.lines)}: ${leaves(o)}`);

/** A roaster has typed them in, or a colleague asks. */
export function businessInvite(d: {
  readonly company: string;
  readonly shop: string | null;
  readonly person: string | null;
  readonly url: string;
}): Mail {
  return d.shop
    ? {
        subject: `${d.shop} takes your orders here now`,
        blocks: [
          { title: `Order from ${d.shop} without a call.` },
          {
            text: `${d.shop} has set up an account for ${d.company}. You see your prices, order in a minute, let orders repeat, and find every invoice in one place. You pay ${d.shop} as before.`,
          },
          { button: "Open the account", to: d.url },
          {
            small: `Nothing changes if you do not. ${d.shop} can still type your orders in, and invoices come by email.`,
          },
        ],
        foot: `${d.shop} gave us your email for your orders. We write to you about them, and about nothing else.`,
      }
    : {
        subject: `${d.person ?? "A colleague"} asks you to order coffee for ${d.company}`,
        blocks: [
          { title: `Order for ${d.company}.` },
          {
            text: `${d.person ?? "A colleague"} asks you to look after the coffee together. You see orders and invoices, and you can change them.`,
          },
          { button: "Join", to: d.url },
        ],
        foot: `${d.person ?? "A colleague"} gave us your email for this. We write to you about ${d.company}, and about nothing else.`,
      };
}

/** "Order placed", also when a roaster typed it in, and when it was changed. */
export function businessOrdered(
  c: CompanyInMail,
  orders: readonly BusinessOrderInMail[],
  d: { readonly changed: boolean; readonly typed: boolean; readonly asks: readonly string[] },
): Mail {
  const [first] = orders;
  const shops = [...new Set(orders.map((o) => w.shortShop(o.shop)))];
  const title = d.changed
    ? "Changed."
    : d.typed
      ? `${shops[0] ?? "Your roaster"} has written it down.`
      : "Ordered.";
  return {
    subject: d.changed ? `Order ${first?.number ?? ""} is changed` : `Your coffee order at ${w.list(shops)}`,
    blocks: [
      { title },
      ...texts(
        ...(orders.length === 1
          ? orders.map(leaves)
          : orders.map((o) =>
              [`${w.poundsList(o.lines)}: ${leaves(o)}`, until(o)].filter(Boolean).join(" "),
            )),
      ),
      { money: [...orders.flatMap(bagLines), ...sums(orders)] },
      ...(d.asks.length > 0
        ? [
            {
              panel: `${w.list(d.asks)} ${d.asks.length === 1 ? "looks" : "look"} at new businesses first`,
              text: "Usually they answer within a day. We write to you then. Nothing is owed before the coffee leaves.",
            },
          ]
        : []),
      ...texts(...(orders.length === 1 ? orders.map(until) : [])),
      {
        button: c.joined ? (orders.length > 1 ? "See the orders" : "See the order") : "Open your account",
        to: c.url,
        quiet: true,
      },
    ],
    why: why(c.name),
  };
}

/** What waited for a yes: an event, a sample, or a first order. */
export function businessAnswer(
  c: CompanyInMail,
  o: BusinessOrderInMail,
  d: { readonly said: "yes" | "no" | "nothing"; readonly words: string | null },
): Mail {
  const shop = w.shortShop(o.shop);
  const what =
    o.kind === "event" ? "your event" : o.kind === "sample" ? "your free sample" : `order ${o.number}`;
  if (d.said === "yes")
    return {
      subject: `${shop} says yes to ${what}`,
      blocks: [
        { title: "They said yes." },
        ...texts(leaves(o), d.words && `They write: “${d.words}”`),
        { money: [...bagLines(o), ...(o.coffeeCents > 0 ? sums([o]) : [])] },
        ...texts(o.coffeeCents > 0 ? "It stands on your next invoice, after the coffee has left." : null),
        { button: "See the order", to: c.url, quiet: true },
      ],
      why: why(c.name),
    };
  return {
    subject: d.said === "no" ? `${shop} cannot do ${what}` : `${shop} did not answer about ${what}`,
    blocks: [
      { title: d.said === "no" ? "Not this time." : "They did not answer." },
      ...texts(
        d.said === "no"
          ? `${o.shop} cannot do it.${d.words ? ` They write: “${d.words}”` : ""}`
          : `We asked ${o.shop} and heard nothing in time. We are sorry. Another roaster can bring it.`,
        "You owe nothing for it.",
      ),
      { button: "See other roasters", to: c.url },
    ],
    why: why(c.name),
  };
}

/** The account at one roaster: open, declined, or over. */
export function businessAccount(
  c: CompanyInMail,
  d: {
    readonly shop: string;
    readonly state:
      | { readonly is: "open"; readonly pays: string; readonly payDays: number | null }
      | { readonly is: "declined" | "closed" };
    readonly words: string | null;
    /** What waited for this yes, and leaves now. */
    readonly orders: readonly BusinessOrderInMail[];
  },
): Mail {
  const shop = w.shortShop(d.shop);
  const { state } = d;
  if (state.is === "open")
    return {
      subject: `Your account at ${shop} is open`,
      blocks: [
        { title: `${shop} said yes.` },
        ...texts(
          state.pays === "here"
            ? "You pay once a month, one invoice for all your roasters."
            : state.pays === "month"
              ? `You pay ${shop} once a month.`
              : `You pay ${shop} ${w.howTheyPay(state.pays, state.payDays)}.`,
          ...eachLeaves(d.orders),
        ),
        ...(d.orders.some((o) => o.coffeeCents > 0)
          ? [{ money: [...d.orders.flatMap(bagLines), ...sums(d.orders)] }]
          : []),
        { button: "Order", to: c.url },
      ],
      why: why(c.name),
    };
  return {
    subject: state.is === "declined" ? `${shop} cannot supply you` : `Your account at ${shop} is closed`,
    blocks: [
      { title: state.is === "declined" ? "Not this roaster." : "This account is closed." },
      ...texts(
        state.is === "declined"
          ? `${d.shop} cannot supply ${c.name} now.${d.words ? ` They write: “${d.words}”` : ""} You owe nothing.`
          : `${d.shop} takes no new orders from ${c.name}. Regular orders there have stopped. What is on its way still comes, and open invoices stay open.`,
      ),
      { button: "See other roasters", to: c.url },
    ],
    why: why(c.name),
  };
}

/** The roast is on another day. */
export function businessMoved(
  c: CompanyInMail,
  o: BusinessOrderInMail,
  d: {
    readonly was: string | null;
    /** `pickup`: the roast stays, and the door is closed on that day, or open after all. */
    readonly what: "roast" | "pickup";
  },
): Mail {
  const shop = w.shortShop(o.shop);
  const on = o.goesOutOn ? w.day(o.goesOutOn, o.today) : "on another day";
  const reason =
    d.what === "roast"
      ? `${shop} moved its roast.`
      : (o.goesOutOn ?? "") < (d.was ?? "")
        ? `${shop} is open on ${on} after all.`
        : `${shop} is closed on the day on which you wanted to come.`;
  return {
    subject: `Your coffee from ${shop} ${d.what === "roast" ? "comes" : "is ready"} ${on}`,
    blocks: [
      { title: o.goesOutOn ? `${w.longDay(o.goesOutOn)} instead.` : "Another day." },
      ...texts(
        `${reason}${d.was ? ` Your coffee was planned for ${w.day(d.was, o.today)}.` : ""} ${leaves(o)}`,
        until(o),
      ),
      { facts: [["Order", `${o.number}, ${w.poundsList(o.lines)}`]] },
      { button: "See the order", to: c.url, quiet: true },
    ],
    why: why(c.name),
  };
}

/** Nothing in it comes back. */
const WAITS = "Your regular order waits now. Pick another coffee for it, and it goes on. Or stop it.";

export function businessCalledOff(
  c: CompanyInMail,
  o: BusinessOrderInMail,
  d: { readonly because: string | null; readonly byShop: boolean },
): Mail {
  const shop = w.shortShop(o.shop);
  const reason = w.whyEnded(d.because);
  const isOver = d.because === "gone";
  return {
    subject: `Order ${o.number} from ${shop} is called off`,
    blocks: [
      { title: "This coffee does not come." },
      ...texts(
        d.byShop
          ? `${o.shop} cannot make it.${reason ? ` They write: ${reason}` : ""}`
          : d.because === "shop_away"
            ? `${shop} takes a break.`
            : reason,
        "You owe nothing for it.",
        o.kind !== "regular"
          ? null
          : isOver
            ? WAITS
            : d.because === "shop_away"
              ? "Your regular order goes on after it."
              : "Your regular order goes on with the next roast.",
      ),
      { facts: [["Order", `${o.number}, ${w.poundsList(o.lines)}`]] },
      { button: isOver ? "Pick another coffee" : "Order something else", to: c.url },
    ],
    why: why(c.name),
  };
}

/** "It went out." */
export function businessOut(
  c: CompanyInMail,
  o: BusinessOrderInMail,
  d: {
    readonly tracking: string | null;
    readonly bill: string | null;
    /** Its roast was stopped in these minutes, and another email says that nobody should serve it. */
    readonly without: readonly string[];
  },
): Mail {
  const shop = w.shortShop(o.shop);
  const title =
    o.getsThere === "delivery"
      ? "It is on its way to you."
      : o.getsThere === "shipping"
        ? "It is in the mail."
        : "It is picked up.";
  return {
    subject: `Your coffee from ${shop}: ${w.poundsAll(o.lines)}`,
    blocks: [
      { title },
      ...texts(
        `${w.poundsList(o.lines)}${o.roastOn ? `, roasted ${w.day(o.roastOn, o.today)}` : ""}.`,
        d.without.length > 0
          ? `The ${w.list(d.without)} in it ${d.without.length === 1 ? "is" : "are"} from a roast that was stopped. Please do not serve ${d.without.length === 1 ? "it" : "them"}.`
          : null,
        d.tracking ? `Tracking number: ${d.tracking}` : null,
      ),
      ...(o.coffeeCents > 0
        ? [{ facts: [["On your invoice", `${w.usd(total(o))}${d.bill ? `, ${d.bill}` : ""}`]] as const }]
        : []),
      { button: "See the order", to: c.url, quiet: true },
      { small: `Something is wrong with it? Tell ${shop}. They take it off your invoice.` },
    ],
    why: why(c.name),
  };
}

/** A whole roast is not right. Whoever sells it by the cup has to hear it first. */
export function businessStopped(
  c: CompanyInMail,
  o: BusinessOrderInMail,
  d: {
    readonly coffee: string;
    readonly roastedOn: string;
    readonly safety: boolean;
    readonly message: string;
    /** They have it. Or it was still in the shop, and nothing of the order comes, or everything else. */
    readonly what: "out" | "all" | "part";
    /** So much came off for it with this, sales tax and all. */
    readonly offCents: number;
    /** Its invoice is closed, so it comes off the next one. */
    readonly next: boolean;
  },
): Mail {
  const shop = w.shortShop(o.shop);
  const writes = `${shop} writes: “${d.message}”`;
  if (d.what === "out")
    return {
      subject: d.safety
        ? `Do not serve the ${d.coffee} from ${shop}`
        : `The ${d.coffee} from ${shop} is not right`,
      blocks: [
        { title: d.safety ? "Please stop serving it now." : "Please put it aside." },
        ...texts(
          `It is about ${d.coffee} roasted ${w.day(d.roastedOn, o.today)}, in your order ${o.number}. The roast date is on the bag.`,
          writes,
          o.coffeeCents === 0
            ? null
            : `You do not pay for it. ${
                d.offCents === 0
                  ? "It is off your invoice already."
                  : d.next
                    ? `Its invoice is closed, so ${w.usd(d.offCents)} comes off the next one with coffee from ${shop}.`
                    : `${w.usd(d.offCents)} is off your invoice already.`
              } If you need other coffee soon, order it, or call them.`,
        ),
        { button: "See the order", to: c.url },
      ],
      why: why(c.name),
    };
  return {
    subject: `The ${d.coffee} from ${shop} does not come`,
    blocks: [
      { title: "This coffee stays there." },
      ...texts(
        `${shop} stopped its roast of ${w.day(d.roastedOn, o.today)} before your ${d.coffee} left. It was for order ${o.number}.`,
        writes,
        // Somebody can forget to press "It went out".
        `If you have it already, please do not serve it, and tell ${shop}.`,
        d.what === "part"
          ? `Everything else in this order comes as planned, and you pay only for that: ${w.poundsList(o.lines)}.`
          : "You owe nothing for it.",
        d.what === "all" && o.kind === "regular" ? "Your regular order goes on with the next roast." : null,
        o.event
          ? `Your event ${w.day(o.event.on, o.today)} needs other coffee now. Please call ${shop}, or order from another roaster.`
          : null,
      ),
      { button: d.what === "part" ? "See the order" : "Order something else", to: c.url },
    ],
    why: why(c.name),
  };
}

/** They have put it aside, and it is fine after all. */
export function businessFineAgain(
  c: CompanyInMail,
  o: BusinessOrderInMail,
  d: { readonly coffee: string; readonly roastedOn: string; readonly safety: boolean },
): Mail {
  const shop = w.shortShop(o.shop);
  return {
    subject: `The ${d.coffee} from ${shop} is fine`,
    blocks: [
      { title: d.safety ? "It was a false alarm." : "You can serve it again." },
      ...texts(
        `It is about ${d.coffee} roasted ${w.day(d.roastedOn, o.today)}, in your order ${o.number}. ${
          d.safety
            ? "We looked into it, and nothing is wrong with it. You can serve it."
            : `${shop} says that it is as it should be.`
        }`,
        `It came off your invoice, and that stays so. If you serve it after all, talk with ${shop} about it.`,
      ),
      { button: "See the order", to: c.url },
    ],
    why: why(c.name),
  };
}

/** Eight in the morning of the day before orders close. */
export function businessSoon(
  c: CompanyInMail,
  o: BusinessOrderInMail,
  d: {
    /** In their regular order, and not in this one. */
    readonly missing: readonly { readonly name: string; readonly isOver: boolean }[];
    /** The roaster sells here until this day, and no other turn fits before it. */
    readonly lastDay: string | null;
  },
): Mail {
  const shop = w.shortShop(o.shop);
  const soldOut = d.missing.filter((m) => !m.isOver).map((m) => m.name);
  const over = d.missing.filter((m) => m.isOver).map((m) => m.name);
  const is = (names: readonly string[]) => (names.length === 1 ? "is" : "are");
  return {
    subject: `${w.poundsAll(o.lines)} from ${shop} ${o.goesOutOn ? `on ${w.day(o.goesOutOn, o.today)}` : "soon"}, as always`,
    blocks: [
      { title: "Your regular order is next." },
      ...texts(`${o.roastOn ? `${shop} roasts it ${w.day(o.roastOn, o.today)}. ` : ""}${leaves(o)}`),
      ...texts(
        soldOut.length > 0 ? `${w.list(soldOut)} ${is(soldOut)} sold out, and not in it this time.` : null,
        over.length > 0
          ? `${w.list(over)} ${is(over)} not for sale anymore, so your order comes without ${over.length === 1 ? "it" : "them"}. You can pick another coffee.`
          : null,
      ),
      { money: [...bagLines(o), ...sums([o])] },
      ...texts(
        o.openUntil
          ? `Skip it or change it until ${w.dayAndTime(o.openUntil, o.timeZone, o.today)}. Without a word it comes.`
          : null,
      ),
      ...(d.lastDay === null
        ? []
        : [
            {
              panel: "This is the last one",
              text: `${shop} sells here until ${w.day(d.lastDay, o.today)}. After that this stops by itself. Other roasters near you can take over.`,
            },
          ]),
      { button: "Skip or change", to: c.url, quiet: true },
    ],
    why: why(c.name),
  };
}

export function businessSkipped(
  c: CompanyInMail,
  o: BusinessOrderInMail,
  d: { readonly plannedOn: string; readonly because: string | null },
): Mail {
  const shop = w.shortShop(o.shop);
  if (d.because === "gone")
    return {
      subject: `The coffee in your regular order at ${shop} is over`,
      blocks: [
        { title: "It is not for sale anymore." },
        ...texts(`${shop} does not sell what is in your regular order anymore.`, WAITS),
        { button: "Pick another coffee", to: c.url },
      ],
      why: why(c.name),
    };
  return {
    subject: `No coffee from ${shop} around ${w.day(d.plannedOn, o.today)}`,
    blocks: [
      { title: "This one is left out." },
      ...texts(
        d.because === "sold_out"
          ? `What is in your regular order is sold out at ${shop}.`
          : d.because === "shop_away"
            ? `${shop} takes no orders at the moment, and does not roast for you around ${w.longDay(d.plannedOn)}.`
            : `${shop} has no roast around ${w.longDay(d.plannedOn)}.`,
        "Your regular order goes on after it. If you need coffee before, order it from somebody else for once.",
      ),
      { button: "Order", to: c.url },
    ],
    why: why(c.name),
  };
}

export function businessTakenOff(
  c: CompanyInMail,
  o: BusinessOrderInMail,
  d: {
    readonly amountCents: number;
    readonly because: string;
    readonly next: boolean;
    readonly bill: string | null;
  },
): Mail {
  const shop = w.shortShop(o.shop);
  return {
    subject: `${w.usd(d.amountCents)} less for order ${o.number}`,
    blocks: [
      { title: `${w.usd(d.amountCents)} comes off.` },
      ...texts(
        `${shop} takes it off order ${o.number}: “${d.because}”`,
        d.next
          ? `Its invoice is closed already, so it comes off the next one with coffee from ${shop}.`
          : `It is off ${d.bill ? `invoice ${d.bill}` : "your invoice"} already.`,
      ),
      { button: "See your invoices", to: c.url, quiet: true },
    ],
    why: why(c.name),
  };
}

export interface BillInMail {
  readonly number: string;
  readonly name: string;
  readonly totalCents: number;
  readonly taxCents: number;
  readonly dueOn: string;
  readonly today: string;
  readonly late: number;
  readonly items: readonly { readonly label: string; readonly amountCents: number }[];
  /** Null: it is paid here. */
  readonly shop: string | null;
  readonly howToPay: string | null;
}
const billMoney = (b: BillInMail): Block => ({
  money: [
    ...b.items.map((i) => ({ label: i.label, amount: w.usd(i.amountCents) })),
    ...(b.taxCents > 0 ? [{ label: "Sales tax", amount: w.usd(b.taxCents) }] : []),
    { label: "Total", amount: w.usd(b.totalCents), kind: "total" as const },
  ],
});
const payWords = (b: BillInMail): string =>
  b.shop === null
    ? "Pay by bank transfer or card. It takes a minute."
    : `You pay ${b.shop} directly.${b.howToPay ? ` ${b.howToPay}` : ""}`;

/** A new bill, a late one, one that is paid, and a transfer that did not get through. */
export function businessBill(
  c: CompanyInMail,
  b: BillInMail,
  d: { readonly what: "new" | "late" | "paid" | "failed"; readonly paidWith: string | null },
): Mail {
  const from = b.shop ? w.shortShop(b.shop) : "Eight Blocks";
  const pay: Block =
    b.shop === null || !c.joined
      ? { button: c.joined ? "Pay now" : "Open your account", to: c.url }
      : { button: "See the invoice", to: c.url, quiet: true };
  if (d.what === "paid")
    return {
      subject: `Invoice ${b.number} is paid. Thank you`,
      blocks: [
        { title: "Paid. Thank you." },
        ...texts(
          `${b.name}, ${w.usd(b.totalCents)}${d.paidWith === "outside" ? `. ${from} has the money.` : "."}`,
        ),
        { button: "See the invoice", to: c.url, quiet: true },
      ],
      why: why(c.name),
    };
  if (d.what === "failed")
    return {
      subject: `The transfer for invoice ${b.number} did not get through`,
      blocks: [
        { title: "Your bank sent it back." },
        ...texts(
          `${w.usd(b.totalCents)} for invoice ${b.number} did not arrive, so it is open again. Please try once more, or pay by card.`,
        ),
        { button: "Pay now", to: c.url },
      ],
      why: why(c.name),
    };
  const isLate = d.what === "late";
  return {
    subject: isLate
      ? `Invoice ${b.number} is ${w.count(b.late, "day")} late`
      : `Invoice ${b.number} from ${from}: ${w.usd(b.totalCents)}`,
    blocks: [
      {
        title: isLate
          ? "Did this one slip through?"
          : `${w.usd(b.totalCents)}, due ${w.day(b.dueOn, b.today)}.`,
      },
      ...texts(
        isLate
          ? `Invoice ${b.number} was due ${w.day(b.dueOn, b.today)}. If the money is on its way already, there is nothing to do.`
          : b.name,
      ),
      billMoney(b),
      ...texts(payWords(b)),
      pay,
    ],
    why: why(c.name),
  };
}

// ---- to a roaster -----------------------------------------------------------------------------------

/** Somebody waits for its yes. */
export function wholesaleAsked(d: {
  readonly company: string;
  readonly kind: string;
  readonly drinkers: number | null;
  readonly isNew: boolean;
  readonly again: boolean;
  readonly order: BusinessOrderInMail | null;
  readonly words: string | null;
  readonly url: string;
}): Mail {
  const { order: o } = d;
  const what =
    o === null
      ? "wants to order from you"
      : o.kind === "event"
        ? "asks for coffee for an event"
        : o.kind === "sample"
          ? "would like to taste your coffee"
          : "wants to order from you";
  const facts: [string, string][] = [
    ["Who", `${d.company}. ${w.companyKind(d.kind, d.drinkers)}`],
    ...(o ? [["What", w.poundsList(o.lines)] as [string, string]] : []),
    ...(o?.event ? [["Event", w.eventSays(o.event, o.today)] as [string, string]] : []),
    ...(o?.roastOn ? [["Your roast", w.day(o.roastOn, o.today)] as [string, string]] : []),
    ...(o && o.coffeeCents > 0 ? [["You charge", w.usd(o.coffeeCents)] as [string, string]] : []),
  ];
  if (o?.kind === "sample") facts[1] = ["What", `${o.lines[0]?.name ?? "Coffee"}. ${w.SAMPLE_SAYS}`];
  return {
    subject: d.again ? `${d.company} still waits for your answer` : `${d.company} ${what}`,
    blocks: [
      { title: d.again ? "They still wait." : `${d.company} ${what}.` },
      ...texts(
        d.again
          ? "Orders for the roast they asked for have closed, so we put it into the next one. Please say yes or no."
          : null,
        d.words && `They write: “${d.words}”`,
      ),
      { facts },
      { button: d.isNew && o?.kind !== "sample" ? "Look at them" : "Answer", to: d.url },
      ...(o?.openUntil
        ? [
            {
              small: `For this roast you can say yes until ${w.dayAndTime(o.openUntil, o.timeZone, o.today)}.`,
            },
          ]
        : []),
    ],
  };
}

export function wholesaleNotAnyMore(o: BusinessOrderInMail): Mail {
  return {
    subject: `${o.company} does not need it anymore`,
    blocks: [
      { title: "Taken back." },
      ...texts(
        `${o.company} took back what it had asked for: ${w.poundsList(o.lines)}${o.event ? `, for ${w.day(o.event.on, o.today)}` : ""}. There is nothing for you to do.`,
      ),
      { button: "See your week", to: o.url, quiet: true },
    ],
  };
}

export function wholesaleCertificate(d: { readonly company: string; readonly url: string }): Mail {
  return {
    subject: `${d.company} sent its resale certificate`,
    blocks: [
      { title: "Please look at it." },
      ...texts(
        `${d.company} sells your coffee on. Once you say that its certificate is right, its price has no sales tax on it. Keep it: the state may ask you for it.`,
      ),
      { button: "Look at it", to: d.url },
    ],
  };
}

/** A month before it ends. `hasNewer`: they have sent the next one already. */
export function wholesaleCertificateEnds(d: {
  readonly company: string;
  readonly until: string;
  readonly hasNewer: boolean;
  readonly url: string;
}): Mail {
  return {
    subject: `The resale certificate of ${d.company} runs out on ${w.monthDay(d.until)}`,
    blocks: [
      { title: `It counts until ${w.monthDay(d.until)}.` },
      ...texts(
        d.hasNewer
          ? `A certificate counts for ${w.numberWord(CERTIFICATE_YEARS)} years. ${d.company} has sent a new one. Look at it and type the day on it, and nothing changes.`
          : `A certificate counts for ${w.numberWord(CERTIFICATE_YEARS)} years. We have asked ${d.company} for a new one. If none comes, sales tax is added to what they buy from that day on.`,
      ),
      { button: "Open their account", to: d.url },
      ...(d.hasNewer
        ? []
        : [{ small: "They gave you a new one on paper? Type the day on it on the same page." }]),
    ],
  };
}

/** The same for whoever sells the coffee on, in one letter for all of its roasters. */
export function businessCertificateEnds(
  company: CompanyInMail,
  d: { readonly at: readonly { readonly shop: string; readonly until: string }[] },
): Mail {
  const [first] = [...d.at].sort((a, b) => a.until.localeCompare(b.until));
  const until = first?.until ?? "";
  const shops = d.at.map((a) => w.shortShop(a.shop));
  return {
    subject: `Your resale certificate runs out on ${w.monthDay(until)}`,
    blocks: [
      { title: "Time for a new certificate." },
      ...texts(
        `A resale certificate counts for ${w.numberWord(CERTIFICATE_YEARS)} years, and the one that ${w.list(shops)} ${shops.length === 1 ? "has" : "have"} from you runs out on ${w.monthDayYear(until)}. Send a new one before that day, and nothing changes. Without it, sales tax is added to what you order from then on.`,
      ),
      { button: company.joined ? "Send a new one" : "Open an account to send it", to: company.url },
      ...(company.joined ? [] : [{ small: "You can also give it to your roaster on paper." }]),
    ],
    foot: why(company.name),
  };
}

/** The day is over on which these should have gone out, and nobody pressed it. */
export function wholesaleForgotten(d: {
  readonly orders: readonly BusinessOrderInMail[];
  readonly url: string;
}): Mail {
  const [one] = d.orders;
  const alone = d.orders.length === 1 ? one : undefined;
  // The button says something else for each way.
  const [way, other] = [...new Set(d.orders.map((o) => o.getsThere))];
  const button =
    w.WENT_OUT[other === undefined && (way === "pickup" || way === "shipping") ? way : "delivery"];
  const isFetched = way === "pickup" && other === undefined;
  // One of them can wait for two orders.
  const names = [...new Set(d.orders.map((o) => o.company))];
  const who = names.length === 1 ? (names[0] ?? "") : `${names.length} businesses`;
  return {
    subject: isFetched
      ? `Did ${who} pick up ${names.length === 1 ? "its" : "their"} coffee?`
      : `Did the coffee for ${who} go out?`,
    blocks: [
      { title: isFetched ? "Do they have it?" : alone ? "Did it go out?" : "Did they go out?" },
      {
        facts: d.orders.map((o): [string, string] => [
          o.company,
          `${w.poundsList(o.lines)}. ${o.goesOutOn ? w.day(o.goesOutOn, o.today) : ""}`,
        ]),
      },
      ...texts(
        `Nobody has pressed “${button}”. Until somebody does, ${alone ? "it stands" : "they stand"} on no invoice, and nobody pays you for ${alone ? "it" : "them"}.`,
      ),
      { button: "Say it now", to: d.url },
      {
        small: isFetched
          ? "They never came? Call them, or open the order and call it off, so they know."
          : `${alone ? "It" : "One"} never left? Open ${alone ? "the order" : "its order"} and call it off, so they know.`,
      },
    ],
  };
}

export function wholesaleMoney(d: {
  readonly company: string;
  readonly number: string;
  readonly totalCents: number;
  readonly url: string;
}): Mail {
  return {
    subject: `${d.company} has paid invoice ${d.number}`,
    blocks: [
      { title: `${w.usd(d.totalCents)} is on the way to you.` },
      ...texts(`${d.company} says so. When it is at your bank, press “It arrived”.`),
      { button: "It arrived", to: d.url },
    ],
  };
}
