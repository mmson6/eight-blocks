import * as w from "@eightblocks/words";
import type { Block, CoffeeInMail, Mail } from "./render";

// News of eight o'clock in the morning (Web 5.10, 5.18). Nobody gets more than one a day.

export interface RoastInMail {
  readonly shop: string;
  readonly roastOn: string;
  readonly orderBy: string;
  readonly timeZone: string;
  readonly coffees: readonly CoffeeInMail[];
  /** How many more there are than the ones above. */
  readonly more: number;
  /** Coffees that nobody can order after this roast. */
  readonly last: readonly string[];
  readonly url: string;
}

function under(r: RoastInMail, more: number) {
  const words = [
    r.last.length > 0 ? `It is the last roast of ${w.list(r.last)}.` : "",
    more > 0 ? `And ${w.count(more, "more coffee")}.` : "",
  ].filter(Boolean);
  return words.length > 0 ? { note: words.join(" ") } : {};
}

/** 5.10 "Blue Door roasts tomorrow. Order by 6:00 pm today" */
export function roastDay(d: { readonly today: string; readonly roasts: readonly RoastInMail[] }): Mail {
  const [first, ...others] = d.roasts;
  if (!first) throw new Error("A roast day without a roast");
  const on = w.when(first.roastOn, d.today);
  if (others.length === 0) {
    const short = w.shortShop(first.shop);
    return {
      subject: `${short} roasts ${on}. Order by ${w.deadline(first.orderBy, first.timeZone, d.today)}`,
      blocks: [
        { title: `${w.sentence(on)}’s roast at ${short}` },
        { coffees: first.coffees, ...under(first, first.more) },
        { button: `Order for ${on}`, to: first.url },
      ],
      why: `You follow ${first.shop}.`,
    };
  }
  const sameDay = others.every((r) => r.roastOn === first.roastOn);
  const names = d.roasts.map((r) => w.shortShop(r.shop));
  return {
    subject: `${names.length === 2 ? w.list(names) : `${w.sentence(w.numberWord(names.length))} roasters you follow`} roast ${sameDay ? on : "soon"}`,
    blocks: [
      { title: sameDay ? `${w.sentence(on)}’s roasts` : "Roasts you can still order from" },
      ...d.roasts.flatMap((r): Block[] => [
        {
          at: `${r.shop}, order by ${w.deadline(r.orderBy, r.timeZone, d.today)}`,
          coffees: r.coffees.slice(0, 3),
          ...under(r, r.more + Math.max(0, r.coffees.length - 3)),
        },
        { button: `Order from ${w.shortShop(r.shop)}`, to: r.url },
      ]),
    ],
    why: `You follow ${w.list(d.roasts.map((r) => r.shop))}.`,
  };
}

export interface CoffeeNews {
  readonly name: string;
  readonly shop: string;
  /** Back, new at a roaster they follow, or what they had searched for. */
  readonly how: "back" | "new" | "searched";
  readonly roast: { readonly on: string; readonly orderBy: string } | null;
  /** Only bags on the shelf. */
  readonly readySince: string | null;
  readonly timeZone: string;
  readonly url: string;
}

const NEWS = {
  back: (c: CoffeeNews) => ({
    subject: `${c.name} is back at ${w.shortShop(c.shop)}`,
    title: `${c.name} is back.`,
  }),
  new: (c: CoffeeNews) => ({
    subject: `New at ${w.shortShop(c.shop)}: ${c.name}`,
    title: `${c.name} is new.`,
  }),
  searched: (c: CoffeeNews) => ({
    subject: `A coffee you searched for is here: ${c.name}`,
    title: `${c.name} is here.`,
  }),
};

const whenToOrder = (c: CoffeeNews, today: string): string =>
  c.roast
    ? `${w.shortShop(c.shop)} roasts it on ${w.day(c.roast.on, today)}. Order by ${w.dayAndTime(c.roast.orderBy, c.timeZone, today)}.`
    : `${w.shortShop(c.shop)} has bags on the shelf${c.readySince ? `, roasted on ${w.day(c.readySince, today)}` : ""}.`;

const ASKED = "You asked us to tell you. This is the only email about it.";

/** 5.18 "Costa Rica West Valley is back at Blue Door" */
export function coffeeNews(d: { readonly today: string; readonly coffees: readonly CoffeeNews[] }): Mail {
  const [first, ...others] = d.coffees;
  if (!first) throw new Error("News without a coffee");
  const followed = [...new Set(d.coffees.filter((c) => c.how === "new").map((c) => c.shop))];
  if (others.length === 0) {
    const { subject, title } = NEWS[first.how](first);
    return {
      subject,
      blocks: [{ title }, { text: whenToOrder(first, d.today) }, { button: "See it", to: first.url }],
      why: first.how === "new" ? `You follow ${first.shop}.` : ASKED,
    };
  }
  const how = { back: "is back", new: "is new", searched: "is here" };
  return {
    subject: `${first.name} and ${w.numberWord(others.length)} more`,
    blocks: [
      { title: `${w.sentence(w.numberWord(d.coffees.length))} coffees for you.` },
      ...d.coffees.map((c) => ({
        text: `[${c.name}](${c.url}) ${how[c.how]}. ${whenToOrder(c, d.today)}`,
      })),
    ],
    why:
      followed.length === 0
        ? "You asked us to tell you. This is the only email about them."
        : `You follow ${w.list(followed)}.`,
  };
}

/** A few words of a shop to its followers (Web 13.2). It looks like 5.18, and carries the name of the shop. */
export function shopWords(d: {
  readonly shop: string;
  readonly about: keyof typeof w.NEWS_ABOUT;
  readonly body: string;
  readonly coffee: { readonly name: string; readonly photo: string | null } | null;
  readonly url: string;
  /** Only to whoever wrote it. */
  readonly isTest: boolean;
}): Mail {
  const title = w.newsTitle(d.about, d.shop);
  return {
    subject: d.isTest ? `Test: ${title}` : title,
    from: `${d.shop} via Eight Blocks`,
    blocks: [
      { title: `${title}.` },
      ...(d.coffee?.photo ? [{ photo: d.coffee.photo, alt: d.coffee.name }] : []),
      { text: d.body },
      { button: "See it", to: d.url },
    ],
    why: d.isTest ? "You asked for a test. Nobody else got it." : `You follow ${d.shop}.`,
  };
}
