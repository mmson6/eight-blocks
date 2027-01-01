import type { ReportAtShop, ReportNow } from "@eightblocks/core/live";
import { DISAGREE_DAYS, SECOND_LOOK_DAYS } from "@eightblocks/core/live";
import * as w from "@eightblocks/words";
import { whyYou } from "./gifts";
import type { OrderInMail } from "./orders";
import type { Block, Mail } from "./render";

// Emails about something that went wrong (Web 5.15, 5.22, 5.41, 5.42, 5.57, 5.58, 5.66, 5.67, 5.73).

const names = (o: OrderInMail): string => w.list(w.eachCoffee(o.bags).map((b) => b.name));

/** 5.41 */
export function reportGot(
  o: OrderInMail,
  d: {
    readonly kind: string;
    readonly url: string;
    readonly state: ReportNow;
    readonly bags: number;
  },
): Mail {
  const { state } = d;
  const told = `You told us about ${o.number}: ${w.problemInText(d.kind)}.`;
  return {
    subject: "We have your report",
    blocks: [
      { title: "We are on it." },
      {
        text:
          state.is === "we_call"
            ? `${told} Please do not drink any more of it. A person calls you today.`
            : state.is === "asks_shop"
              ? `${told} We asked ${o.shop}, and they have until ${w.dayAndTime(state.answerBy.toISOString(), o.timeZone, o.today)} to answer. If they do not, you get ${w.newBags(d.bags)} or your money back.`
              : state.is === "with_us" && state.isSecond
                ? `You asked us to look again at ${o.number}: ${w.problemInText(d.kind)}. A person reads all of it once more and answers within ${SECOND_LOOK_DAYS} working days.`
                : `${told} A person answers within ${w.workingHours(o.promises.answerHours)}, Monday to Friday, 9:00 am to 5:00 pm.`,
      },
      { button: "See the report", to: d.url, quiet: true },
    ],
  };
}

/** 5.22 */
export function problemSolved(
  o: OrderInMail,
  d: {
    readonly newBag: {
      readonly number: string;
      readonly roastOn: string | null;
      readonly pickupFrom: string | null;
      readonly arrives: { readonly from: string; readonly until: string } | null;
      readonly bags: number;
      readonly url: string;
    } | null;
    /** What one of us wrote. */
    readonly answer: string | null;
    /** What they do with it. `in_shop`: its roast was stopped before they had it. `none`: they never had one. */
    readonly firstBag: "keep" | "throw_away" | "in_shop" | "none";
  },
): Mail {
  const bag = d.newBag;
  if (!bag) {
    return {
      subject: `About your order ${o.number}`,
      blocks: [
        { title: "Sorted." },
        { text: d.answer ?? "" },
        { button: "See the order", to: o.url, quiet: true },
      ],
    };
  }
  const isOne = bag.bags === 1;
  const [it, they] = isOne ? ["it", "It"] : ["them", "They"];
  const when = bag.arrives
    ? ` ${they} ${isOne ? "arrives" : "arrive"} ${w.days(bag.arrives.from, bag.arrives.until)}.`
    : bag.pickupFrom
      ? ` You can pick ${it} up from ${w.dayAndTime(bag.pickupFrom, o.timeZone, o.today)}.`
      : "";
  const firstOnes = isOne ? "the first bag" : "the first ones";
  const first = {
    keep: o.gift ? ` ${o.gift.to} can keep ${firstOnes}.` : ` Keep ${firstOnes}.`,
    throw_away: o.gift
      ? ` Please tell ${o.gift.to} to close ${firstOnes} and throw ${it} away.`
      : ` Close ${firstOnes} and throw ${it} away.`,
    in_shop: isOne ? " The first one stays in the shop." : " The first ones stay in the shop.",
    none: "",
  };
  return {
    subject: w.newBagIs({ state: "comes", bags: bag.bags }),
    blocks: [
      { title: `Sorted. ${w.sentence(w.newBags(bag.bags))} ${isOne ? "is" : "are"} coming.` },
      ...(d.answer ? [{ text: d.answer }] : []),
      {
        text: `${w.shortShop(o.shop)} ${bag.roastOn ? `roasts ${it} on ${w.day(bag.roastOn, o.today)}` : `sends ${it}`}.${when}${first[d.firstBag]}`,
      },
      { small: `Order ${bag.number} · nothing to pay` },
      { button: "See the order", to: bag.url, quiet: true },
    ],
  };
}

/** 5.42 */
export function saidNo(
  o: OrderInMail,
  d: {
    readonly kind: string;
    /** null: it is about the whole order, or about a payment. */
    readonly coffee: string | null;
    /** In our words. null: their one refund for taste is used, since this day. */
    readonly answer: string | null;
    readonly tasteRefundOn: string | null;
    readonly suggest: { readonly name: string; readonly url: string } | null;
    readonly againUrl: string | null;
  },
): Mail {
  const other = d.suggest ? ` From what you told us, ${d.suggest.name} may suit you better.` : "";
  return {
    subject: `About your ${d.coffee ?? `order ${o.number}`}`,
    blocks: [
      { title: `${w.saidNo(d.kind)}.` },
      {
        text: d.answer
          ? d.answer
          : `We cover taste once per customer, and we did that${d.tasteRefundOn ? ` on ${w.day(d.tasteRefundOn, o.today)}` : " before"}.${other}`,
      },
      ...(d.suggest ? [{ button: "See it", to: d.suggest.url }] : []),
      ...(d.againUrl ? [{ text: `[Ask us to look again](${d.againUrl})` }] : []),
    ],
  };
}

/** 5.66 */
export function bagFound(o: OrderInMail, d: { readonly shopWrote: string | null }): Mail {
  return {
    subject: "They found your bag",
    blocks: [
      { title: "It is there." },
      {
        text: `Your ${names(o)} is at the counter of ${o.shop}, with your name on it. Sorry for the wait.`,
      },
      ...(d.shopWrote ? [{ panel: `${o.shop} wrote`, text: `“${d.shopWrote}”` }] : []),
      {
        text: `Come by until ${o.holdUntil ? w.day(o.holdUntil, o.today) : "next week"}, ${w.daysLong(o.promises.closedDays)} longer than planned. Or tell us, and we mail it to you for free.`,
      },
      { button: "Open the order", to: o.url },
    ],
  };
}

/** 5.67. A week after a new bag arrived or a refund went out. */
export function wasItRight(
  o: OrderInMail,
  d: {
    readonly kind: string;
    readonly how: "new_bag" | "refund";
    readonly bags: number;
    readonly on: string;
    readonly yesUrl: string;
    readonly noUrl: string;
  },
): Mail {
  return {
    subject: "Was it all right in the end?",
    blocks: [
      { title: "Did we get it right?" },
      {
        // The shop can have told us, too: a box came back to it, and the bags in it were damaged.
        text: `It is about ${o.number}: ${w.problemInText(d.kind)}, and ${d.how === "new_bag" ? `${w.newBags(d.bags)} came on ${w.monthDay(d.on)}` : `your money went back on ${w.monthDay(d.on)}`}.`,
      },
      {
        buttons: [
          { label: "Yes", to: d.yesUrl },
          { label: "Not really", to: d.noUrl },
        ],
      },
      { small: "A person reads every “not really”." },
    ],
  };
}

/** What is said about the bag of a stopped roast. */
interface StoppedBag {
  readonly coffee: string;
  /** What stands on their receipt: this coffee, or the set that it is in. */
  readonly bought: string;
  readonly roastedOn: string;
  /** So many bags of it are in their order. */
  readonly bags: number;
  /** They have not picked it up yet, or its box has not left. */
  readonly isInShop?: boolean;
}
const batchOf = (o: OrderInMail, d: StoppedBag): string =>
  `Something went wrong in the ${d.coffee} that ${o.shop} roasted on ${w.day(d.roastedOn, o.today)}.`;

/** 5.58. Day or night. Whoever has given it away hears whom to tell. */
export function doNotDrink(
  o: OrderInMail,
  d: StoppedBag & {
    readonly message: string;
    readonly refundCents: number;
    readonly moneyOn: string;
    readonly canHaveNewBag: boolean;
    /** They got it for this bag before, so nothing more comes and there is nothing to choose. */
    readonly had?: "money" | "new_bag" | null;
    /** The friend who has the gift hears it from us, too. */
    readonly friendKnows?: boolean;
    /** The mail had the box before the shop could keep it. `maybe`: with two coffees the shop may have taken this one out. */
    readonly came?: "yes" | "maybe";
    readonly url: string;
  },
): Mail {
  const isOne = d.bags === 1;
  const [it, theBag] = isOne ? ["it", "The bag"] : ["them", "The bags"];
  const came = {
    yes: isOne
      ? "The mail had it before the shop could keep it, so it comes all the same. "
      : "The mail had them before the shop could keep them, so they come all the same. ",
    maybe: `The mail has your box, and ${isOne ? "the bag" : "the bags"} may be in it. `,
    no: "",
  }[d.came ?? "no"];
  const money = {
    money: "You have had it back already",
    new_bag: isOne ? "You got a new bag for it already" : "You got new bags for them already",
    none: `${w.usd(d.refundCents)} goes back ${w.when(d.moneyOn, o.today)}`,
  };
  const friend = o.gift && !d.isInShop ? o.gift.to : null;
  const mine =
    d.bought !== d.coffee
      ? `It is in your ${d.bought}.`
      : o.gift
        ? `Your gift for ${o.gift.to} is one of them.`
        : isOne
          ? "Your bag is one of them."
          : `Your ${w.numberWord(d.bags)} bags are from it.`;
  const bag = d.isInShop
    ? `${mine} ${isOne ? "It stays" : "They stay"} in the shop, so you have nothing to do. ${w.ifTheyHaveIt(o.gift, d.bags)}.${
        o.gift ? "" : ` Close ${it} and throw ${it} away.`
      }`
    : friend
      ? `Your gift for ${friend} is one of them. ${came}${theBag} ${isOne ? "has" : "have"} to be closed and thrown away. ${
          d.friendKnows
            ? "We wrote to them, too, but a call from you is faster."
            : "We cannot write to them, so please call."
        }`
      : `${mine} ${came}Close ${it} and throw ${it} away.`;
  return {
    subject: friend
      ? `Please tell ${friend} not to drink it`
      : d.isInShop
        ? `About your ${o.gift ? `gift for ${o.gift.to}` : d.bought} from ${o.shop}`
        : `Please do not drink your ${d.bought}`,
    blocks: [
      {
        title: friend
          ? `Please tell ${friend} not to drink it.`
          : d.isInShop
            ? isOne
              ? "It stays in the shop."
              : "They stay in the shop."
            : "Please do not drink it.",
      },
      { text: `${batchOf(o, d)} ${bag}` },
      { text: d.message },
      {
        facts: [
          ["Your money", money[d.had ?? "none"]],
          ...(d.canHaveNewBag
            ? ([[`Want ${w.newBags(d.bags)} instead?`, `[Say yes here](${d.url})`]] as const)
            : []),
          ...(d.isInShop ? [] : ([["Not feeling well?", "Call a doctor, then tell us"]] as const)),
        ],
      },
      { button: "Read more", to: d.url },
    ],
  };
}

/** The same for a roast that was only not right. It is safe to drink, and it may not be what they expect at the door. */
export function leftAllTheSame(
  o: OrderInMail,
  d: StoppedBag & {
    /** What they got for it before. */
    readonly had?: "money" | "new_bag" | null;
    readonly url: string;
  },
): Mail {
  const who = o.gift ? o.gift.to : null;
  const then = {
    new_bag: ` ${who ? "The" : "Your"} ${d.bags === 1 ? "new bag comes" : "new bags come"} as well.`,
    money: " The money for it stays yours.",
    none: ` You can still [choose](${d.url}): ${w.newBags(d.bags)}, or your money back.`,
  };
  return {
    subject: who ? `The first box for ${who} comes all the same` : "The first box comes all the same",
    blocks: [
      { title: "The first box comes all the same." },
      {
        text: `The mail had it before ${o.shop} could keep it. In it is the ${d.coffee} from ${w.day(d.roastedOn, o.today)} that did not turn out right. It is safe to drink, so ${who ? `${who} can keep it` : "keep it, or give it away"}.${then[d.had ?? "none"]}`,
      },
      { button: "See the order", to: o.url, quiet: true },
    ],
  };
}

/** The same to a friend who has a gift, if they have told us where it goes. */
export function doNotDrinkGift(
  o: OrderInMail,
  d: StoppedBag & { readonly from: string; readonly message: string; readonly url: string },
): Mail {
  return {
    subject: `Please do not drink the coffee from ${d.from}`,
    blocks: [
      { title: "Please do not drink it." },
      {
        text: `${batchOf(o, d)} ${
          d.bags === 1
            ? `The bag that ${d.from} sent you is one of them. Close it and throw it away.`
            : `The ${w.numberWord(d.bags)} bags that ${d.from} sent you are from it. Close them and throw them away.`
        }`,
      },
      { text: d.message },
      {
        facts: [
          ["Not feeling well?", "Call a doctor, then tell us"],
          [d.from, "Knows it, too, and hears from us what happens now"],
        ],
      },
      { button: "Read more", to: d.url },
    ],
    foot: whyYou(d.from),
  };
}

/** After “Please do not drink it”, when nothing was wrong. What we promised in that email stays. */
export function falseAlarm(
  o: OrderInMail,
  d: StoppedBag & {
    /** What they chose. `null`: nothing yet, and then the money goes back by itself. */
    readonly choice: "new_bag" | "refund" | "settled" | "other_roast" | null;
    readonly refundCents: number;
    readonly moneyOn: string;
    readonly url: string;
  },
): Mail {
  const stays = {
    new_bag: `What we promised stays: your ${d.bags === 1 ? "new bag comes" : "new bags come"} as planned.`,
    // It went out when they chose it, or this morning.
    refund: "What we promised stays: the money for it is yours.",
    settled: `You had your money or ${w.newBags(d.bags)} for it before, and that stays so.`,
    other_roast: `Your ${d.bags === 1 ? "bag comes" : "bags come"} from another roast now, and that stays so.`,
    none: `What we promised stays: ${w.usd(d.refundCents)} goes back on ${w.day(d.moneyOn, o.today)}. Until then you can [choose ${w.newBags(d.bags)}](${d.url}) instead.`,
  };
  const [asked, bag] = d.isInShop
    ? ["We stopped", ""]
    : o.gift
      ? [`We asked you to warn ${o.gift.to} about`, " Whoever still has it can drink it."]
      : ["We asked you not to drink", " If you still have it, you can drink it."];
  return {
    subject: o.gift ? `Good news about your gift for ${o.gift.to}` : `Good news about your ${d.bought}`,
    blocks: [
      { title: "It was a false alarm." },
      {
        text: `${asked} the ${d.coffee} that ${o.shop} roasted on ${w.day(d.roastedOn, o.today)}. We looked into it, and nothing is wrong with it.${bag}`,
      },
      { text: stays[d.choice ?? "none"] },
      { text: "Sorry for the scare!" },
      { button: "See your order", to: o.url, quiet: true },
    ],
  };
}

/** The same to a friend whom we had asked not to drink a gift. */
export function falseAlarmGift(d: { readonly coffee: string; readonly from: string }): Mail {
  return {
    subject: `The coffee from ${d.from} is fine`,
    blocks: [
      { title: "It was a false alarm." },
      {
        text: `We asked you not to drink the ${d.coffee} that ${d.from} sent you. We looked into it, and nothing is wrong with it. If you still have it, you can drink it.`,
      },
      { text: "Sorry for the scare!" },
    ],
    foot: whyYou(d.from),
  };
}

/** 5.73. In the words of the shop. */
export function batchNotRight(
  o: OrderInMail,
  d: {
    /** What stands on their receipt. */
    readonly bought: string;
    readonly message: string;
    readonly signed: string;
    readonly refundCents: number;
    readonly chooseBy: string;
    readonly canHaveNewBag: boolean;
    readonly bags: number;
    /** They have not picked it up yet, and may be on their way there. */
    readonly isInShop?: boolean;
    readonly url: string;
  },
): Mail {
  return {
    subject: `About your ${o.gift ? `gift for ${o.gift.to}` : d.bought} from ${o.shop}`,
    blocks: [
      { title: "This one was not right." },
      { panel: d.signed, text: `“${d.message}”` },
      d.canHaveNewBag
        ? {
            buttons: [
              { label: d.bags === 1 ? "New bag" : "New bags", to: `${d.url}?want=new_bag` },
              { label: `${w.usd(d.refundCents)} back`, to: `${d.url}?want=refund` },
            ],
          }
        : { button: `${w.usd(d.refundCents)} back`, to: `${d.url}?want=refund` },
      {
        small: `${d.isInShop ? (d.bags === 1 ? "The bag stays in the shop." : "The bags stay in the shop.") : o.gift ? `It is safe to drink, so ${o.gift.to} can keep it.` : "It is safe to drink."} No answer by ${w.day(d.chooseBy, o.today)} means money back.`,
      },
    ],
  };
}

/** We write back (Web 10.21). It looks like 5.41. */
export function ourAnswer(d: {
  readonly body: string;
  /** null: there is no page of this conversation for them. */
  readonly url: string | null;
  readonly about: string;
  /** They did not ask. We began. */
  readonly weBegan?: boolean;
}): Mail {
  return {
    subject: d.weBegan ? "A line from Eight Blocks" : `About ${d.about}`,
    blocks: [
      { title: d.weBegan ? "A line from us." : "Our answer." },
      ...d.body.split(/\n{2,}/).map((text) => ({ text })),
      d.url
        ? { button: "Write back", to: d.url, quiet: true as const }
        : { small: "Write back by answering this email. A person reads it." },
    ],
  };
}

/** A line from the shop about an order (Web 7.14). Answers come to us. */
export function lineFromShop(o: OrderInMail, d: { readonly body: string; readonly url: string }): Mail {
  return {
    subject: `${w.shortShop(o.shop)} about your order ${o.number}`,
    from: `${o.shop} via Eight Blocks`,
    blocks: [
      { title: `A line from ${w.shortShop(o.shop)}.` },
      { panel: o.shop, text: `“${d.body}”` },
      { button: "Write back", to: d.url, quiet: true },
    ],
  };
}

// ---- To the shop ------------------------------------------------------------------------------------

/** 5.15 */
export function shopProblem(
  o: OrderInMail,
  d: {
    readonly kind: string;
    readonly newBag: { readonly number: string; readonly roastOn: string | null } | null;
    readonly refundCents: number | null;
    readonly shopPays: boolean;
    readonly state: ReportAtShop;
    /** It costs the shop something, so it can disagree. */
    readonly mayAnswer: boolean;
    /** They can have it mailed instead. */
    readonly ships: boolean;
    /** They have it mailed now, because they came for nothing. */
    readonly isMailed: boolean;
    readonly silent: boolean;
    readonly batch: boolean;
    /** Somebody could get ill, so these roasts are stopped since this minute. */
    readonly stopped: readonly StoppedInMail[];
    readonly shippedOn: string | null;
    /** A box is late because the shop gave it away late: the day on which it was to leave. */
    readonly wasToLeave: string | null;
    readonly url: string;
  },
): Mail {
  const who = w.shortName(o.name);
  const what = w.PROBLEMS_AT_SHOP[d.kind] ?? w.problem(d.kind);
  const bags = w.bagsIn(o.bags);
  const solved = d.newBag
    ? `We are sending ${w.newBags(bags)}${d.newBag.roastOn ? ` from your ${w.day(d.newBag.roastOn, o.today)} roast` : ""}. ${bags === 1 ? "It is" : "They are"} on your roast plan as ${d.newBag.number}.`
    : d.refundCents
      ? `We gave ${who} ${w.usd(d.refundCents)} back.`
      : d.isMailed
        ? `${who} has it mailed now.`
        : null;
  const isDecided = solved !== null && d.mayAnswer;
  const cost =
    d.state.is === "with_us" || d.state.is === "asks_shop"
      ? "One of us is reading it and answers today."
      : d.state.is === "they_choose"
        ? `They came for nothing, so they choose now: ${w.moreDays(o.promises.closedDays)}${d.ships ? ", a box, or the money. A box or the money" : " or the money. The money"} comes out of your next payout.`
        : solved === null
          ? d.state.is === "we_call"
            ? `We call ${who} today, too.`
            : `We answered ${who}, and gave nothing back. It costs you nothing.`
          : d.shopPays
            ? `${solved} ${d.isMailed ? "The postage" : "It"} comes out of your next payout${d.silent ? `, because nobody answered us in ${w.count(o.promises.shopHours, "hour")}` : ""}.`
            : `${solved} We pay for it. You are not charged.`;
  const [stop] = d.stopped;
  return {
    subject: stop ? `Take the ${stopped(d.stopped)} off the shelf now` : `${what} (${o.number})`,
    blocks: [
      { title: d.batch ? `Two people say the same about one roast.` : `${who}: ${what.toLowerCase()}.` },
      ...(stop ? offTheShelf(d.stopped, "safety") : []),
      {
        coffees: o.bags.map((b) => ({
          name: b.name,
          detail: `${w.sizeTimes(b)}, ${w.grind(b.grind)}`,
          photo: b.photo,
        })),
        note: `${o.number}${d.shippedOn ? ` · shipped ${w.day(d.shippedOn, o.today)}` : ""}`,
      },
      {
        text: d.wasToLeave
          ? `It was to leave on ${w.day(d.wasToLeave, o.today)}, and since you gave it to USPS they are in time with it. ${cost}`
          : cost,
      },
      ...(d.batch
        ? [
            {
              text: "Please taste it yourself. If the whole roast is off, stop the batch, and everybody who has it hears from us.",
            },
          ]
        : []),
      { button: isDecided ? "See it, or disagree" : "See it", to: d.url },
      ...(isDecided ? [{ small: `You have ${DISAGREE_DAYS} days to disagree.` }] : []),
    ],
  };
}

/** A roast of a shop that nobody may sell. `url`: what to do now, and who has it. */
export interface StoppedInMail {
  readonly coffee: string;
  readonly roastedOn: string;
  readonly url: string;
}
/** "April 20 Guji Hambela", "April 20 Guji Hambela and Marcala" */
const stopped = (all: readonly StoppedInMail[]): string =>
  `${w.dateName(all[0]?.roastedOn ?? "")} ${w.list(all.map((s) => w.shortCoffee(s.coffee)))}`;
const offTheShelf = (all: readonly StoppedInMail[], kind: "quality" | "safety"): Block[] => [
  {
    text: `${kind === "safety" ? "Nobody should drink it" : "It is not as it should be"}. Take every bag of this roast off the shelf: at the counter, for your own website, and what waits for a café. Do not sell any, and do not hand any over. Here it is off sale already${kind === "safety" ? ", and we call you today" : ""}.`,
  },
  ...all.map((s) => ({
    button: all.length === 1 ? "What to do now" : `What to do now: ${w.shortCoffee(s.coffee)}`,
    to: s.url,
  })),
];

/** We have stopped a roast ourselves. After a report `shopProblem` says it, and whoever stops one of their own knows it. */
export const roastStopped = (d: {
  readonly stop: StoppedInMail;
  readonly kind: "quality" | "safety";
  /** What people read, or will read. */
  readonly because: string;
}): Mail => ({
  subject: `Take the ${stopped([d.stop])} off the shelf now`,
  blocks: [
    { title: `We have stopped your ${stopped([d.stop])}.` },
    { text: `“${d.because}”` },
    ...offTheShelf([d.stop], d.kind),
  ],
});

/** 5.82. After "I disagree": one of us has read both sides. */
export function bothSidesRead(
  o: OrderInMail,
  d: {
    readonly shopWasRight: boolean;
    readonly text: string;
    /** What comes back to the shop. */
    readonly backCents: number;
    /** The next day on which money leaves. */
    readonly payoutOn: string;
    readonly customerGot: "new_bag" | "refund" | null;
    readonly url: string;
  },
): Mail {
  const who = w.firstName(o.name);
  const keeps = d.customerGot
    ? ` ${who} keeps the ${d.customerGot === "new_bag" ? "new bag" : "money"} either way.`
    : "";
  return {
    subject: d.shopWasRight ? `You were right about ${o.number}` : `${o.number}: we stay with our decision`,
    blocks: [
      { title: d.shopWasRight ? "You were right." : "We stay with our decision." },
      { text: `We read both sides of ${o.number} again. ${d.text}` },
      {
        text: d.shopWasRight
          ? `${d.backCents > 0 ? `${w.usd(d.backCents)} goes back to you with the payout of ${w.day(d.payoutOn, o.today)}.` : "It costs you nothing."}${keeps}`
          : `What we took stays as it is.${keeps}`,
      },
      { button: "See it", to: d.url },
    ],
  };
}

/** 5.57 */
export function shopQuestion(
  o: OrderInMail,
  d: {
    readonly kind: string;
    readonly handedOverAt: string | null;
    readonly answerBy: string;
    readonly url: string;
  },
): Mail {
  const who = w.shortName(o.name);
  const until = w.dayAndTime(d.answerBy, o.timeZone, o.today);
  const another = d.kind === "given_to_someone_else";
  const bags = w.bagsIn(o.bags);
  const [bag, is, it] = bags === 1 ? ["bag", "is", "it"] : ["bags", "are", "them"];
  return {
    subject: another
      ? `Somebody else took ${who}’s ${bag}?`
      : `${who} is at your counter. Where ${is} the ${bag}?`,
    blocks: [
      {
        title: another
          ? `Who picked ${it} up?`
          : `${bags === 1 ? "Is this bag" : "Are these bags"} on your shelf?`,
      },
      {
        text: another
          ? `You marked ${o.number} handed over${d.handedOverAt ? ` on ${w.dayAndTime(d.handedOverAt, o.timeZone, o.today)}` : ""}. ${w.firstName(o.name)} says: that was not me. Please tell us by ${until}.`
          : `${w.firstName(o.name)} came for ${o.number} (${names(o)}) and nobody found ${it}. Please look, and tell us by ${until}.`,
      },
      { button: "We mixed them up", to: `${d.url}?answer=mixed_up`, quiet: true },
      { button: `The ${bag} ${is} still here`, to: `${d.url}?answer=still_here`, quiet: true },
      ...(another
        ? [{ button: `It was ${w.firstName(o.name)}`, to: `${d.url}?answer=was_here`, quiet: true } as const]
        : []),
      {
        small: `Without an answer ${w.firstName(o.name)} gets ${w.newBags(bags)}, and it comes out of your next payout.`,
      },
    ],
  };
}

/** 5.78 */
export function nobodyCame(
  o: OrderInMail,
  d: {
    /** null: it came for a bag that was not right, so nobody pays for it. */
    readonly receivesCents: number | null;
    readonly paidOn: string;
    readonly keepUntil: string;
    readonly url: string;
  },
): Mail {
  const who = w.shortName(o.name);
  const [bags, are] = w.bagsIn(o.bags) === 1 ? ["bag", "it is"] : ["bags", "they are"];
  return {
    subject: `${who} did not come${d.receivesCents === null ? "" : ". You are paid"}`,
    blocks: [
      { title: "Nobody came for it." },
      {
        text: `Nobody picked up ${who}’s ${names(o)} in time, and the order is closed.${d.receivesCents === null ? "" : ` Your ${w.usd(d.receivesCents)} comes with the payout on ${w.day(d.paidOn, o.today)}.`}`,
      },
      {
        panel: `Please keep the ${bags} until ${w.day(d.keepUntil, o.today)}`,
        text: `${w.firstName(o.name)} may still come for it, or pay to have ${bags === "bag" ? "it" : "them"} mailed. Then we write to you. After ${w.monthDay(d.keepUntil)} ${are} yours.`,
      },
      { button: "Open the order", to: d.url },
    ],
  };
}

/** 5.79. `ready` and `left`: the promised hour is over. */
export function didYouRoast(d: {
  readonly what: "roast" | "ready" | "left";
  readonly bags: number;
  readonly orders: number;
  readonly on: string;
  readonly today: string;
  /** Some of them are picked up. We ask again when that begins, and about boxes on the morning after they should have left. */
  readonly pickups: boolean;
  readonly pickupFrom: string | null;
  /** That hour was over before this letter went out. */
  readonly pickupIsOver: boolean;
  /** The day on which the boxes should have left. */
  readonly leavesOn: string | null;
  /** So long after the promised hour a customer can take the money (`market.shop_answer_hours`). */
  readonly answerHours: number;
  readonly url: string;
}): Mail {
  const again = !d.pickups
    ? `on the morning after ${d.orders === 1 ? "the box" : "the boxes"} should have left`
    : `when pickup starts${d.pickupFrom ? `, ${d.pickupFrom}` : ""}`;
  const wait = `${w.count(d.orders, "customer")} ${d.orders === 1 ? "waits" : "wait"} for the word`;
  if (d.what !== "roast") {
    const ready = d.what === "ready";
    return {
      subject: `${ready ? "Is it ready?" : "Did it leave?"} ${wait}`,
      blocks: [
        { title: ready ? "Is it ready?" : "Did it leave?" },
        {
          text: ready
            ? `Pickup should have started, and ${w.count(d.orders, "order")} ${d.orders === 1 ? "is" : "are"} not marked ready. ${d.orders === 1 ? "Its page now says" : "Their pages now say"} “It is not ready yet”.`
            : `${w.count(d.orders, "box", "boxes")} should have left ${d.leavesOn && w.daysBetween(d.leavesOn, d.today) !== 1 ? `on ${w.day(d.leavesOn, d.today)}` : "yesterday"}, and USPS has not seen ${d.orders === 1 ? "it" : "them"} yet.`,
        },
        { button: "Open today", to: d.url },
        {
          small: `If we hear nothing for ${w.hoursLong(d.answerHours)}, your customers can take their money back.`,
        },
      ],
    };
  }
  // Nothing goes out in the night. Asked at nine, it comes in the morning.
  const isToday = d.on === d.today;
  const title = `Did you roast ${isToday ? "today" : `on ${w.nearDay(d.on, d.today)}`}?`;
  return {
    subject: `${title} ${wait}`,
    blocks: [
      { title },
      {
        text: `${w.count(d.bags, "bag")} in ${w.count(d.orders, "order")} ${d.bags === 1 ? "was" : "were"} planned for ${isToday ? "today, " : ""}${w.day(d.on, d.today)}, and nobody has pressed “All roasted” yet. Your customers get their email the moment you do.`,
      },
      { button: "Yes, all roasted", to: `${d.url}?do=all` },
      { button: "Only some of it", to: `${d.url}?do=some`, quiet: true },
      { button: isToday ? "Not today" : "On another day", to: `${d.url}?do=move`, quiet: true },
      {
        small: d.pickupIsOver
          ? `Pickup should have started already. If we hear nothing for ${w.hoursLong(d.answerHours)}, your customers can take their money back.`
          : `We ask once more ${again}. ${w.sentence(w.hoursLong(d.answerHours))} after that, your customers can take their money back.`,
      },
    ],
  };
}

/** The label service was silent when somebody pressed "Print", and answered later. Looks like 5.79. */
export function labelsReady(d: { readonly count: number; readonly url: string }): Mail {
  const one = d.count === 1;
  return {
    subject: one
      ? "Your shipping label is there now"
      : `Your ${w.numberWord(d.count)} shipping labels are there now`,
    blocks: [
      { title: one ? "Your label is there." : "Your labels are there." },
      {
        text: `USPS labels did not work when you pressed “Print”. Now they do. Put ${one ? "it on the box" : "them on the boxes"}, and drop ${one ? "it" : "them"} off or let the mail collect ${one ? "it" : "them"}.`,
      },
      { button: one ? "Print it" : "Print them", to: d.url },
    ],
  };
}

/** To the shop: its boxes are often heavier or bigger than their labels say. */
export function boxesMeasured(d: {
  readonly count: number;
  /** The newest of them. */
  readonly boxes: readonly { readonly number: string; readonly label: string; readonly found: string }[];
  readonly cents: number;
  readonly days: number;
  readonly url: string;
}): Mail {
  return {
    subject: `USPS measured ${w.count(d.count, "box", "boxes")} of yours`,
    blocks: [
      { title: "Your boxes are heavier or bigger than their labels say." },
      { facts: d.boxes.map((b) => [b.number, `Label: ${b.label}. USPS: ${b.found}`] as const) },
      {
        text: `USPS took ${w.usd(d.cents)} more for them in the last ${d.days} days, and we paid it. Please weigh one box when it is packed, and measure it on the outside. The page for labels remembers what you type.`,
      },
      { button: "Open shipping labels", to: d.url },
    ],
  };
}

/** 5.35 */
export function beforeRoast(d: {
  readonly on: string;
  readonly today: string;
  readonly lines: readonly { readonly name: string; readonly pounds: number }[];
  /** Of orders from here. 0: only businesses wait for this roast. */
  readonly bags: number;
  /** So many pounds of it are for businesses, and so many the shop has added for its own website, for others and for the shelf. */
  readonly business: number;
  readonly added: number;
  readonly planUrl: string;
}): Mail {
  const pounds = d.lines.reduce((n, l) => n + l.pounds, 0);
  const others = [
    ...(d.business > 0 ? [`${d.business.toFixed(2)} lb of it is for businesses`] : []),
    ...(d.added > 0
      ? [`${d.added.toFixed(2)} lb ${d.business > 0 ? "" : "of it "}is what you added yourself`]
      : []),
  ];
  const when = w.when(d.on, d.today);
  const day = when ? w.sentence(when) : w.day(d.on, d.today);
  return {
    subject: `${day}’s roast: ${d.bags > 0 ? `${w.count(d.bags, "bag")}, ` : ""}${pounds.toFixed(2)} lb`,
    blocks: [
      { title: `${day}: ${pounds.toFixed(2)} lb.` },
      { facts: d.lines.map((l) => [l.name, `${l.pounds.toFixed(2)} lb`] as const) },
      {
        text: `Orders are closed. ${others.length > 0 ? `${w.list(others)}. ` : ""}You can still add to it on the roast plan, and the pack list is ready to print.`,
      },
      { button: "Open the roast plan", to: d.planUrl },
    ],
  };
}
