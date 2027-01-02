import type { Database, Scoped } from "@eightblocks/adapters";
import { withLook } from "@eightblocks/adapters";
import { paths } from "@eightblocks/contracts/paths";
import { type Alarm, atLocal, type Clock, localTime, STOP_LATE_DAYS } from "@eightblocks/core";
import * as w from "@eightblocks/words";
import type { Config } from "./config";

/** `now`: the phone rings, day and night. `daytime`: it rings, but not at night. `quiet`: a message. */
type How = "now" | "daytime" | "quiet";

interface Words {
  readonly title: string;
  readonly text: string;
  readonly path: string;
  readonly how: How;
}
type About = Readonly<Record<string, string>>;
type WordsFor = (trx: Scoped, about: About) => Promise<Words> | Words;

export interface RingDeps {
  readonly alarm: Alarm;
  readonly config: Config;
  readonly database: Database;
  readonly clock: Clock;
}

const DAY = { from: 8 * 60, until: 21 * 60 };

/** From a row of the outbox to words for one of us (docs/JOBS_AND_MESSAGES.md, part 4). A date: not before then. */
export const makeRingAlarm =
  ({ alarm, config, database, clock }: RingDeps) =>
  async (about: About): Promise<Date | null> => {
    const { words, zone } = await withLook(database, { kind: "system" }, async (trx) => ({
      words: await (ALARMS[about.what ?? ""] ?? unknown)(trx, about),
      // We live where we began.
      zone: await trx
        .selectFrom("market")
        .select("timezone")
        .orderBy("created_at")
        .limit(1)
        .executeTakeFirst(),
    }));
    if (words.how === "daytime") {
      const now = clock.now();
      const timeZone = zone?.timezone ?? "UTC";
      const { day, minutes } = localTime(now, timeZone);
      if (minutes < DAY.from) return atLocal(day, DAY.from, timeZone);
      if (minutes >= DAY.until) {
        const tomorrow = localTime(new Date(now.getTime() + 12 * 3_600_000), timeZone).day;
        return atLocal(tomorrow, DAY.from, timeZone);
      }
    }
    const { what = "", ...rest } = about;
    await alarm.ring({
      key: [
        what,
        ...Object.keys(rest)
          .sort()
          .map((k) => rest[k]),
      ].join(":"),
      title: words.title,
      text: words.text,
      url: `${config.webUrl}${paths.admin()}${words.path}`,
      loud: words.how !== "quiet",
    });
    return null;
  };

/** What waits for one of us, and where it stands (Web 10.1). */
const PROMISED = "We promised an answer within one working day.";
const TO_CHECK: Readonly<Record<string, readonly [title: string, path: string, text?: string]>> = {
  claim: ["Somebody claims a page", "/listings"],
  license: ["A license to look at", "/roasteries"],
  opening: ["A shop wants to open", "/roasteries"],
  suggestion: ["A roastery we do not have", "/listings"],
  listing_report: ["Something on a page is wrong", "/listings"],
  numbers: [
    "A shop asks for help with its numbers",
    "/roasteries",
    "We may look until nine tonight, and every page we open is written down for them.",
  ],
  dispute: [
    "A customer went to their bank",
    "/problems",
    "The bank took the money back and wants to hear from us. We can answer once.",
  ],
};

const CONCERNS: Readonly<Record<string, string>> = {
  food_safety: "Food safety",
  false_date: "A roast date that is not true",
  identity: "Somebody who is not who they say",
  other: "Something else",
};

const unknown: WordsFor = (_trx, about) => ({
  title: "Something needs you",
  text: about.what ?? "",
  path: "",
  how: "quiet",
});

async function dispute(trx: Scoped, id: string | undefined) {
  const row = await trx
    .selectFrom("bank_dispute as d")
    .innerJoin("checkout as c", "c.id", "d.checkout_id")
    .select(["d.amount_cents", "d.respond_by", "c.number"])
    .where("d.id", "=", id ?? "")
    .executeTakeFirst();
  return `EB-${row?.number ?? "?"}, ${w.usd(row?.amount_cents ?? 0)}`;
}

const ALARMS: Readonly<Record<string, WordsFor>> = {
  safety: async (trx, about) => {
    const what = about.stopId
      ? await trx
          .selectFrom("batch_stop as s")
          .innerJoin("roastery as r", "r.id", "s.roastery_id")
          .innerJoin("product as p", "p.id", "s.product_id")
          .select(["r.name as shop", "p.name as coffee"])
          .where("s.id", "=", about.stopId)
          .executeTakeFirst()
      : await trx
          .selectFrom("problem_report as r")
          .innerJoin("orders as o", "o.id", "r.order_id")
          .innerJoin("roastery as x", "x.id", "o.roastery_id")
          .leftJoin("product as p", "p.id", "r.product_id")
          .select(["x.name as shop", "p.name as coffee"])
          .where("r.id", "=", about.reportId ?? "")
          .executeTakeFirst();
    return {
      title: "Nobody should drink it",
      text: `${what?.coffee ?? "A coffee"} by ${what?.shop ?? "a roastery"}. Call the customer, then the shop.`,
      path: "/problems",
      how: "now",
    };
  },
  concern: async (trx, about) => {
    const shop = await trx
      .selectFrom("roastery")
      .select("name")
      .where("id", "=", about.roasteryId ?? "")
      .executeTakeFirst();
    return {
      title: `A concern about ${shop?.name ?? "a roastery"}`,
      text: `${CONCERNS[about.kind ?? "other"] ?? "Something else"}. Somebody wrote to us from its page.`,
      path: "/problems",
      how: about.kind === "food_safety" ? "now" : "quiet",
    };
  },
  unpaid_bill: (_trx, about) => ({
    title: `A business has not paid for ${w.span(STOP_LATE_DAYS)}`,
    text: `Invoice ${about.bill ?? "?"}. It cannot order anything until it is paid. Call them before they find out.`,
    path: "/businesses",
    how: "daytime",
  }),
  bill_came_back: (_trx, about) => ({
    title: "A bank took back the money for an invoice",
    text:
      about.how === "open"
        ? `Invoice ${about.bill ?? "?"} was paid by card, and its owner disputes it. Stripe waits for an answer.`
        : `Invoice ${about.bill ?? "?"}. It is open again, and the business has an email about it.`,
    path: "/businesses",
    how: "quiet",
  }),
  answers_late: (_trx, about) => ({
    title: "Somebody waits for our answer",
    text: `${w.count(Number(about.many ?? 0), "question or report", "questions and reports")} longer than the hours that we have named. They stand under Problems and Messages.`,
    path: "/problems",
    how: "quiet",
  }),
  refund_failed: () => ({
    title: "A refund came back",
    text: "The card is closed. Pay it another way.",
    path: "/orders",
    how: "quiet",
  }),
  to_check: (_trx, about) => {
    const [title, path, text = PROMISED] = TO_CHECK[about.of ?? ""] ?? ["Something waits for a look", ""];
    return { title, text, path, how: "quiet" };
  },
  not_my_order: () => ({
    title: "“This is not my order”",
    text: "Somebody else typed their email. The order goes on.",
    path: "/orders",
    how: "quiet",
  }),
  call_the_shop: async (trx, about) => {
    const shop = await trx
      .selectFrom("roastery")
      .select(["name", "slug"])
      .where("id", "=", about.roasteryId ?? "")
      .executeTakeFirst();
    return {
      title: `Call ${shop?.name ?? "a shop"}`,
      text: `It missed a goal ${about.standing === "hidden" ? "three" : "two"} months in a row. With the first shops of a city nothing happens by itself.`,
      path: "/problems/quality",
      how: "quiet",
    };
  },
  books_differ: async (trx, about) => {
    const row = await trx
      .selectFrom("stripe_day")
      .select("differences")
      .where("day", "=", (about.day ?? "") as never)
      .executeTakeFirst();
    const n = (row?.differences as unknown[] | undefined)?.length ?? 0;
    return {
      title: "Our books and Stripe differ",
      text: `${w.count(n, "line")} of ${w.day(about.day ?? "")}. The payouts have stopped until one of us has looked.`,
      path: "/money",
      how: "daytime",
    };
  },
  dispute_due: async (trx, about) => ({
    title: "A bank waits for our proof",
    text: `${await dispute(trx, about.id)}. Without an answer the customer keeps the money.`,
    path: "/problems",
    how: "quiet",
  }),
  dispute_last_day: async (trx, about) => ({
    title: "Last day to answer a bank",
    text: `${await dispute(trx, about.id)}. Without an answer today the customer keeps the money.`,
    path: "/problems",
    how: "daytime",
  }),
  no_news: (_trx, about) => ({
    title: "Stripe’s news do not arrive",
    text: `${about.many === "1" ? "One message" : `${about.many ?? "Some"} messages`} of the last day did not reach us. A customer who goes to the bank is told to us that way, and it has a last day. Look at the webhooks in the Stripe dashboard.`,
    path: "/money",
    how: "daytime",
  }),
  helper_silent: (_trx, about) => ({
    title: `${about.helper ?? "A company"} does not answer`,
    text: "More than three times in ten minutes. Look at its status page first.",
    path: "",
    how: "daytime",
  }),
  mistake: async (trx, about) => {
    const m = await trx
      .selectFrom("mistake")
      .select(["place", "said", "times"])
      .where("id", "=", about.id ?? "")
      .executeTakeFirst();
    return {
      title: "Something of ours broke",
      text: m
        ? `${m.place}. ${m.said}${m.times > 1 ? `. ${w.count(m.times, "time")} so far` : ""}`
        : "It is not there anymore.",
      path: "/mistakes",
      how: "quiet",
    };
  },
  name_hidden: async (trx, about) => {
    const o = await trx
      .selectFrom("orders")
      .select("number")
      .where("id", "=", about.orderId ?? "")
      .executeTakeFirst();
    return {
      title: "A shop has hidden a name",
      text: `The name on ${o?.number ?? "an order"} is an insult, says the shop. Look at who typed it.`,
      path: "/orders",
      how: "quiet",
    };
  },
  mistakes_often: (_trx, about) => ({
    title: "Our own pages break again and again",
    text: `${w.count(Number(about.many ?? 0), "time")} in ten minutes. If a release went out just now, take it back (DEPLOY.md, part 5).`,
    path: "/mistakes",
    how: "daytime",
  }),
  emails_wait: (_trx, about) => ({
    title: "Emails wait",
    text: `${w.count(Number(about.many ?? 0), "email")} should have left more than 15 minutes ago. Does the worker run?`,
    path: "",
    how: "daytime",
  }),
  plan_used_up: (_trx, about) => ({
    title: `Our plan at ${about.helper ?? "a company"} is used up`,
    text: "Nothing goes out for the rest of the day there: no receipt, no code to sign in. Take the next plan, and what waits goes out within a quarter of an hour.",
    path: "/switches",
    how: "daytime",
  }),
  mail_comes_back: (_trx, about) => ({
    title: "Too many emails come back",
    text: `${about.bounced} of ${about.sent} in a week. From 4% on Resend stops all of our emails, the codes to sign in too. The monthly reports to roasteries wait until it is better. Take the addresses that do not work out of the directory.`,
    path: "/listings",
    how: "daytime",
  }),
  wallet_ends: (_trx, about) => ({
    title: `Cards for Apple Wallet end on ${w.monthDay(about.day ?? "")}`,
    text: "Apple's certificate for them is good for a year. After that no card changes anymore, and nobody can take a new one. Make the next one now: docs/MOBILE.md, part 6.",
    path: "",
    how: about.soon === "yes" ? "daytime" : "quiet",
  }),
  stuck: (_trx, about) => ({
    title: "A message is stuck",
    text: `Number ${about.id} (${about.kind}). We tried six times in 15 hours.`,
    path: "",
    how: "quiet",
  }),
  money_stuck: async (trx, about) => {
    const row = await trx
      .selectFrom("outbox")
      .select("last_error")
      .where("id", "=", Number(about.id))
      .executeTakeFirst();
    return {
      title: about.kind === "payout" ? "A payout does not leave" : "A refund does not leave",
      text: `Number ${about.id}. Stripe says: “${row?.last_error ?? "nothing"}”. We try it again every 12 hours until it has left, and ring once a day. Often our balance at Stripe is too low: add money there.`,
      path: "/money",
      how: "daytime",
    };
  },
  silent_job: (_trx, about) => ({
    title: "A job is silent",
    text: `“${about.job}” did not run for twice its usual time, or it fails again and again.`,
    path: "",
    how: "quiet",
  }),
  claim_can_go: () => ({
    title: "A claim can go to the mail",
    text: "A box is lost or broken for 15 days. The carrier takes the claim from today on.",
    path: "/problems/boxes",
    how: "quiet",
  }),
  claim_late: () => ({
    title: "A claim runs out in ten days",
    text: "Nobody has sent it to the carrier yet. After its last day the money is gone.",
    path: "/problems/boxes",
    how: "quiet",
  }),
  tax_towns: (_trx, about) => ({
    title: "Look up the sales tax",
    text: `${about.towns}. New rates can start on ${w.day(about.until ?? "")}.`,
    path: "/cities",
    how: "quiet",
  }),
  tax_towns_now: (_trx, about) => ({
    title: "Sales tax: days are left",
    text: `Nobody has looked up ${about.towns}. New rates can start on ${w.day(about.until ?? "")}.`,
    path: "/cities",
    how: "daytime",
  }),
  near_the_line: (_trx, about) => ({
    title: `Sales in ${w.stateName(about.region ?? "")} come near the line`,
    text: "In twelve months the shops there have sold almost as much through us as the law allows before we have to collect the tax ourselves. Talk to the accountant now.",
    path: "/money",
    how: "quiet",
  }),
  mail_holidays: (_trx, about) => ({
    title: `Type in the holidays of the mail for ${about.year}`,
    text: "Without them the pages promise boxes on days on which no mail comes.",
    path: "/cities",
    how: "quiet",
  }),
  postage_moved: (_trx, about) => ({
    title: "Postage has moved",
    text: `By more than $1 for ${w.count(Number(about.shops ?? 0), "shop")}. The pages show the new price already.`,
    path: "/cities",
    how: "quiet",
  }),
  dispute_over: async (trx, about) => ({
    title: about.how === "won" ? "The bank believed us" : "The bank gave the money to the customer",
    text: `${await dispute(trx, about.id)}.`,
    path: "/problems",
    how: "quiet",
  }),
};
