import * as w from "@hereabouts/words";
import type { Block, Mail } from "./render";

// About the owner's numbers (docs/JOBS_AND_MESSAGES.md, "To an owner: the numbers"). These emails hold amounts. They are
// written the moment they leave, for a person who may read them, and their text is kept nowhere.

type Fact = readonly [string, string];
const linked = (words: string, url: string): string => `[${words}](${url})`;

/** 5.59. Every Monday, when everything is in. */
export function weekReady(d: {
  readonly title: string;
  readonly from: string;
  readonly until: string;
  readonly kept: number;
  /** In whole dollars. Null: there is no complete week before. */
  readonly change: number | null;
  readonly yearBefore: number | null;
  readonly bars: readonly { readonly from: string; readonly kept: number }[];
  readonly steps: readonly (w.StepWords & { readonly url: string })[];
  /** Lines that somebody asked for: who has gone quiet, a new price of green, a date of the season. */
  readonly more: readonly { readonly text: string; readonly url: string }[];
  readonly sources: string;
  readonly url: string;
  readonly sourcesUrl: string;
}): Mail {
  const change =
    d.change === null
      ? ""
      : d.change === 0
        ? " The same as the week before"
        : ` ${w.dollars(Math.abs(d.change))} ${d.change < 0 ? "less" : "more"} than the week before`;
  const year =
    d.yearBefore === null || d.yearBefore <= 0
      ? ""
      : d.kept >= d.yearBefore * 1.9
        ? `${change ? "," : ""} ${d.kept >= d.yearBefore * 2.6 ? "far more than" : "twice as much as"} a year ago`
        : `${change ? "," : ""} ${w.whole(Math.abs(d.kept - d.yearBefore))} ${d.kept < d.yearBefore ? "less" : "more"} than a year ago`;
  const sentence = `${change}${year}`.trim();
  return {
    subject: d.title,
    blocks: [
      { title: `${d.title.replace(/ last week$/, "")}.` },
      { text: `${w.weekName(d.from, d.until)}.${sentence ? ` ${sentence}.` : ""}` },
      ...(d.bars.length > 1
        ? [
            {
              alt: `What was kept in the last ${w.count(d.bars.length, "week")}`,
              columns: d.bars.map((b, i) => ({
                label: (d.bars.length - 1 - i) % 4 === 0 && i < d.bars.length - 2 ? w.monthDay(b.from) : "",
                value: b.kept,
                shown: w.whole(b.kept),
              })),
            } satisfies Block,
          ]
        : []),
      ...(d.steps.length > 0
        ? [
            {
              facts: d.steps.map((s): Fact => [s.short[0], linked(s.short[1], s.url)]),
            } satisfies Block,
          ]
        : [{ text: "Nothing has to be done this week." } satisfies Block]),
      ...(d.more.length > 0
        ? [{ text: d.more.map((m) => linked(m.text, m.url)).join("\n") } satisfies Block]
        : []),
      { button: "Open my week", to: d.url },
      { small: `${d.sources} ${linked("Where they come from", d.sourcesUrl)}` },
    ],
  };
}

/** 5.70. The first one. One week says little. */
export function firstReview(d: {
  readonly kept: number;
  readonly url: string;
  readonly weighUrl: string;
}): Mail {
  return {
    subject: "Your first week, in one number",
    blocks: [
      {
        title:
          d.kept >= 0
            ? `You kept about ${w.roughly(d.kept)}.`
            : `The week cost you about ${w.roughly(-d.kept)}.`,
      },
      {
        text: "One week says little, but now there is a start. Next Monday there are two bars, and in a month you see what is usual for you.",
      },
      { button: "Open my week", to: d.url },
      { button: "Weigh one batch, make it exact", to: d.weighUrl, quiet: true },
    ],
  };
}

/** 5.71. Monday morning, and a place has no number yet. */
export function numberMissing(d: {
  readonly places: readonly {
    readonly place: string;
    readonly lastDay: string | null;
    readonly sendsFiles: boolean;
    /** Orders of a connected store wait for a word. Then nothing has to be typed for this place. */
    readonly waitsUrl: string | null;
  }[];
  readonly fileUrl: string;
  readonly typeUrl: string;
}): Mail {
  const waits = d.places.flatMap((p) => (p.waitsUrl ? [{ place: p.place, url: p.waitsUrl }] : []));
  const rest = d.places.filter((p) => p.waitsUrl === null);
  const placeOf = (place: string) => (place === "counter" ? "your counter" : "your website");
  const looks = waits.map((x): Block => ({ button: `Look at ${placeOf(x.place)}`, to: x.url }));
  if (rest.length === 0) {
    return {
      subject: "One look, and your week is complete",
      blocks: [
        { title: "One look?" },
        {
          text: `Orders from ${w.list(waits.map((x) => placeOf(x.place)))} wait for one word from you: a name in them is new to us. Then your Monday review is complete.`,
        },
        ...looks,
      ],
    };
  }
  const [one] = rest;
  const what = w.list(rest.map((p) => w.placeSales(p.place)));
  const until =
    rest.length === 1 && one?.lastDay
      ? one.sendsFiles
        ? `The last file ends on ${w.monthDay(one.lastDay)}, so`
        : `The last number is for the time until ${w.monthDay(one.lastDay)}, so`
      : "Without them";
  const isFile = rest.some((p) => p.sendsFiles);
  return {
    subject: `${w.sentence(what)} ${rest.length === 1 && one?.place === "wholesale" ? "is" : "are"} missing`,
    blocks: [
      { title: "Two minutes?" },
      {
        text: `${until} your Monday review is not complete. ${isFile ? "Upload the next one, or type one number." : "One number is enough."}`,
      },
      ...(isFile ? [{ button: "Upload the file", to: d.fileUrl } satisfies Block] : []),
      { button: "Type one number", to: d.typeUrl, ...(isFile ? { quiet: true } : {}) },
      ...(waits.length > 0
        ? [
            {
              text: `Orders from ${w.list(waits.map((x) => placeOf(x.place)))} wait for one word from you, too.`,
            } satisfies Block,
            ...looks,
          ]
        : []),
    ],
  };
}

/** 5.62. The first Monday of a month. */
export function monthReady(d: {
  readonly title: string;
  readonly yearBefore: { readonly month: string; readonly kept: number } | null;
  readonly facts: readonly Fact[];
  readonly notesFrom: string | null;
  readonly month: string;
  readonly url: string;
  readonly shareUrl: string;
}): Mail {
  return {
    subject: d.title,
    blocks: [
      { title: `${d.title}.` },
      ...(d.yearBefore
        ? [
            {
              text: `${w.whole(d.yearBefore.kept)} in ${w.monthName(d.yearBefore.month)} last year.`,
            } satisfies Block,
          ]
        : []),
      {
        facts: [
          ...d.facts,
          ...(d.notesFrom
            ? [[`Two notes from ${w.monthName(d.notesFrom)}`, linked("Did it work?", d.url)] as Fact]
            : []),
        ],
      },
      { button: `Open ${w.monthName(d.month)}`, to: d.url },
      { button: "Send it to my accountant", to: d.shareUrl, quiet: true },
    ],
  };
}

/** 5.61. Ten days before a tax date. */
export function taxDate(d: {
  readonly due: string;
  readonly today: string;
  readonly from: string;
  readonly until: string;
  readonly cents: number;
  readonly gaps: number;
  readonly site: string;
  readonly discount: number;
  readonly url: string;
}): Mail {
  const nothing = d.cents === 0;
  return {
    subject: nothing
      ? `The sales tax form is due on ${w.day(d.due)}`
      : `Sales tax is due on ${w.day(d.due)}, ${w.whole(d.cents)}`,
    blocks: [
      { title: `Due ${w.weekdayName(d.due)}, ${w.monthDay(d.due)}.` },
      {
        text: `Your sheet for ${w.periodShort(d.from, d.until)} is filled in${d.gaps > 0 ? `, but ${w.count(d.gaps, "counter day")} ${d.gaps === 1 ? "is" : "are"} missing. After that it is` : ". It is"} a few numbers to copy into ${d.site}.${nothing ? " There is nothing to pay, but the state wants the form all the same." : ""}${d.discount > 0 ? ` If you file on time, ${w.whole(d.discount)} of it ${d.discount >= 200 ? "stay" : "stays"} with you.` : ""}`,
      },
      { button: "Open the sheet", to: d.url },
      { small: "This is a reminder, not tax advice." },
    ],
  };
}

/** 5.76. On the last day, only if nothing is marked as filed. */
export function taxLastDay(d: {
  readonly from: string;
  readonly until: string;
  readonly cents: number;
  readonly site: string;
  readonly url: string;
  readonly filedUrl: string;
}): Mail {
  return {
    subject: `Sales tax is due today${d.cents > 0 ? `, ${w.whole(d.cents)}` : ""}`,
    blocks: [
      { title: "Due today." },
      {
        text: `Your sales tax for ${w.periodShort(d.from, d.until)} has to be in ${d.site} before midnight. After that the state adds a penalty, and what you get for filing on time is gone.`,
      },
      { button: "Open the sheet", to: d.url },
      { button: "I filed it", to: d.filedUrl, quiet: true },
      { small: "This is a reminder, not tax advice." },
    ],
  };
}

/** 5.61 for income tax: one of the four payments a year. */
export function incomeTaxDate(d: {
  readonly due: string;
  readonly from: string;
  readonly until: string;
  readonly needed: number;
  readonly aside: number;
  readonly url: string;
}): Mail {
  return {
    subject: `Income tax is due on ${w.day(d.due)}, about ${w.roughly(d.needed)}`,
    blocks: [
      { title: `Due ${w.weekdayName(d.due)}, ${w.monthDay(d.due)}.` },
      {
        text: `For ${w.periodShort(d.from, d.until)} it comes to about ${w.roughly(d.needed)}, from the part of what you kept that you chose. ${d.aside > 0 ? `You have put ${w.whole(d.aside)} aside.` : "You have not marked anything as put aside yet."}`,
      },
      { button: "Look at it", to: d.url },
      { small: "This is a reminder, not tax advice. Your accountant knows what else changes the sum." },
    ],
  };
}

/** 5.60. A green coffee has to be ordered within a week. */
export function orderGreen(d: {
  readonly name: string;
  readonly by: string;
  readonly today: string;
  readonly runsOutOn: string | null;
  readonly supplier: string | null;
  readonly leadDays: number;
  readonly bags: number;
  readonly lastsUntil: string | null;
  readonly cents: number;
  readonly url: string;
  readonly orderedUrl: string;
}): Mail {
  const days = Math.max(0, Math.round((Date.parse(d.by) - Date.parse(d.today)) / 86_400_000));
  return {
    subject: `Order ${d.name} ${w.by(d.by, d.today)}`,
    blocks: [
      {
        title:
          days === 0
            ? `Order ${d.name} today.`
            : `${w.sentence(w.numberWord(days))} ${days === 1 ? "day" : "days"} left for ${d.name}.`,
      },
      {
        text: `${d.runsOutOn ? `At this pace it runs out on ${w.monthDay(d.runsOutOn)}, and ` : ""}${d.supplier ?? "your importer"} needs ${w.count(d.leadDays, "day")}.${d.bags > 0 && d.lastsUntil ? ` ${w.sentence(w.numberWord(d.bags))} ${d.bags === 1 ? "bag lasts" : "bags last"} until ${w.monthDay(d.lastsUntil)}${d.cents > 0 ? ` and ${d.bags === 1 ? "costs" : "cost"} ${w.usd(d.cents)}` : ""}.` : ""}`,
      },
      { button: "See the order", to: d.url },
      { small: `Already ordered? ${linked("Tell us", d.orderedUrl)} and we stop asking.` },
    ],
  };
}

/** 5.63. In the same hour, while the beans are still in the tray. */
export function batchLost(d: {
  readonly name: string;
  readonly number: number;
  readonly on: string;
  readonly lossBps: number;
  readonly usualBps: number;
  readonly logUrl: string;
  readonly stopUrl: string;
}): Mail {
  const lost = `${(d.lossBps / 100).toFixed(1)}%`;
  return {
    subject: `${d.name}, batch ${d.number}, lost ${lost}`,
    blocks: [
      { title: "That is more than usual." },
      {
        text: `Batch ${d.number} of ${d.name} on ${w.day(d.on)} lost ${lost} of its weight. Usual is ${Math.round(d.usualBps / 100)}%. Taste it before you pack it.`,
      },
      {
        buttons: [
          { label: "It tastes fine", to: d.logUrl },
          { label: "Stop this batch", to: d.stopUrl },
        ],
      },
    ],
  };
}

/** 5.64. A day of the next six weeks falls under the line that the owner drew. */
export function bankLow(d: {
  readonly on: string;
  readonly left: number;
  readonly floor: number;
  /** "Rent and the Brazil order" */
  readonly because: readonly string[];
  readonly easier: { readonly what: string } | null;
  readonly url: string;
}): Mail {
  return {
    subject: `${w.monthDay(d.on)} looks tight`,
    blocks: [
      {
        title:
          d.left >= 0
            ? `On ${w.monthDay(d.on)} about ${w.whole(d.left)} is left.`
            : `On ${w.monthDay(d.on)} you are ${w.whole(-d.left)} short.`,
      },
      {
        text: `${d.because.length > 1 ? `${w.sentence(w.list(d.because))} fall on the same days. ` : d.because.length === 1 ? `${w.sentence(d.because[0] ?? "")} leaves the bank then. ` : ""}You asked us to tell you when a day falls under ${w.whole(d.floor)}.${d.easier ? ` Paying for ${d.easier.what} on arrival would help.` : ""}`,
      },
      { button: "See the cash plan", to: d.url },
    ],
  };
}

/** "Send to Joel", "Send to your accountant": that something is there, and no amount. */
export function lookAtThis(d: {
  readonly by: string;
  readonly shop: string;
  readonly what: string;
  readonly url: string;
}): Mail {
  return {
    subject: `${d.by} wants you to see ${d.what} of ${d.shop}`,
    blocks: [
      { title: `${w.sentence(d.what)} is ready.` },
      { text: `${d.by} sent you this from ${d.shop}. You sign in with this email address.` },
      { button: "Open it", to: d.url },
    ],
  };
}

/** 5.72. To all owners. */
export function youLetUsLook(d: {
  readonly by: string;
  readonly until: string;
  readonly stopUrl: string;
}): Mail {
  return {
    subject: "We can see your numbers until tonight",
    blocks: [
      { title: "You asked for help." },
      {
        text: `${d.by} let us look at your review and costs until ${d.until}. We see what you see and can change nothing. Every page we open is written down for you.`,
      },
      { button: "Stop it now", to: d.stopUrl, quiet: true },
    ],
  };
}

/** 5.81. To whoever of the team forwarded a letter without a paper in it. */
export function noPaperInIt(d: { readonly shop: string; readonly url: string }): Mail {
  return {
    subject: "There was no invoice in your email",
    blocks: [
      { title: "We found no PDF and no photo." },
      {
        text: `You sent an email to the costs of ${d.shop}, and it had no paper in it. Some shops write the receipt into the email itself. Then save it as a PDF, or take a picture of it.`,
      },
      { button: "Send the paper", to: d.url },
    ],
  };
}

/** 5.83. A shop system, a register or a bank that handed in its numbers by itself, and does not any more. */
export function sourceStopped(d: {
  readonly source: w.SourceKind;
  readonly why: w.SourceTrouble;
  readonly places: readonly w.SourcePlace[];
  readonly since: Date;
  readonly timeZone: string;
  readonly today: string;
  readonly url: string;
}): Mail {
  const said = w.sourceTrouble(d.source, d.why, { at: d.since, timeZone: d.timeZone, today: d.today });
  const missing =
    d.source === "bank"
      ? "Until then new payments do not come in by themselves."
      : `Until then the sales of ${w.sourcePlaces(d.places)} are missing in your Monday review.`;
  return {
    subject: said.title,
    blocks: [
      { title: `${said.title}.` },
      { text: `${said.text} ${missing}` },
      { button: "Connect it again", to: d.url },
      ...(d.source === "bank"
        ? []
        : [{ small: "Or upload a file, or type one number. Both still work." } satisfies Block]),
    ],
  };
}

/** 5.84. A customer of the shop's own store asks what is known about them. Shopify passes it on, and we to the owner. */
export function customerAsks(d: {
  readonly email: string;
  readonly store: string;
  readonly person: {
    readonly name: string | null;
    readonly firstOn: string | null;
    readonly lastOn: string | null;
    readonly orders: number;
    readonly cents: number;
    readonly bought: readonly string[];
  } | null;
}): Mail {
  const p = d.person;
  return {
    subject: "A customer of your store asks what you know about them",
    blocks: [
      { title: "Somebody wants to know what you know." },
      {
        text: `${d.email} has asked ${d.store} which data you have about them, and Shopify has passed it on to us. ${
          p
            ? "This is everything about them that came from your store into your numbers. Copy it into your answer."
            : "In your numbers there is nothing about them, so your answer only needs what Shopify itself shows you."
        }`,
      },
      ...(p
        ? [
            {
              facts: [
                ["Email", d.email],
                ["Name", p.name ?? "None"],
                [
                  "Orders",
                  p.firstOn && p.lastOn
                    ? `${p.orders}, ${p.firstOn === p.lastOn ? `on ${w.dayWithYear(p.firstOn)}` : `from ${w.dayWithYear(p.firstOn)} to ${w.dayWithYear(p.lastOn)}`}`
                    : "None",
                ],
                ["Together", w.usd(p.cents)],
                ...(p.bought.length > 0 ? [["Bought", p.bought.join(", ")] as Fact] : []),
              ],
            } satisfies Block,
          ]
        : []),
      {
        small:
          "Shopify asks for an answer within 30 days. The answer comes from you, because it is your store.",
      },
    ],
  };
}

/** 5.68. From the roaster, to a regular who allowed it. */
export function fromTheRoaster(d: {
  readonly shop: string;
  readonly address: string | null;
  readonly from: string;
  readonly body: string;
  readonly usual: { readonly name: string; readonly quantity: number; readonly url: string } | null;
}): Mail {
  return {
    from: `${d.from} from ${d.shop}`,
    subject: d.usual
      ? `Your ${d.usual.name}? asks ${d.from} from ${d.shop}`
      : `A note from ${d.from} at ${d.shop}`,
    blocks: [
      { title: `A note from ${d.from}.` },
      // Their own words, line by line. A link that somebody hides behind other words stays visible as it is.
      ...d.body
        .replace(/\[/g, "(")
        .replace(/\]/g, ")")
        .split(/\n+/)
        .filter((line) => line.trim() !== "")
        .map((line): Block => ({ text: line })),
      ...(d.usual
        ? [
            {
              button:
                d.usual.quantity === 1
                  ? `Yes, my usual ${d.usual.name}`
                  : `Yes, my usual ${w.numberWord(d.usual.quantity)} bags`,
              to: d.usual.url,
            } satisfies Block,
          ]
        : []),
    ],
    why: `You buy from ${d.shop} and allowed them to write to you.`,
    foot: `Sent by Hereabouts for ${d.shop}${d.address ? `, ${d.address}` : ""}.`,
  };
}
