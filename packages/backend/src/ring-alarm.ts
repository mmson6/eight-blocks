import type { Database, Scoped } from "@hereabouts/adapters";
import { withActor } from "@hereabouts/adapters";
import { type Alarm, atLocal, type Clock, localTime } from "@hereabouts/core";
import * as w from "@hereabouts/words";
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
    const { words, zone } = await withActor(database, { kind: "system" }, async (trx) => ({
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
      url: `${config.webUrl}/admin${words.path}`,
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
  return `HB-${row?.number ?? "?"}, ${w.usd(row?.amount_cents ?? 0)}`;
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
  dispute_over: async (trx, about) => ({
    title: about.how === "won" ? "The bank believed us" : "The bank gave the money to the customer",
    text: `${await dispute(trx, about.id)}.`,
    path: "/problems",
    how: "quiet",
  }),
};
