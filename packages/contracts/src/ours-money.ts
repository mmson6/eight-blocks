import { z } from "zod";
import { Cents, Day, Moment } from "./common";
import { endpoint } from "./endpoint";

// Our own books (Web 10.15). An entry is a list of accounts with amounts that sum to zero.

const Entry = z.object({
  id: z.string(),
  at: Moment,
  kind: z.string(),
  /** "EB-1042-A" */
  number: z.string().nullable(),
  /** What it is about at the payment company, or our own id. */
  ref: z.string().nullable(),
  lines: z.array(z.object({ account: z.string(), shop: z.string().nullable(), cents: Cents })),
});
const Month = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/);

export const getOurMoney = endpoint({
  id: "getOurMoney",
  method: "GET",
  path: "/v1/admin/money",
  door: "us",
  what: "What we hold, what goes out, what is ours, the entries, and whether the payment company says the same.",
  query: z.object({
    /** `next` of the page before. */
    before: z.string().max(80).optional(),
    /** Only what belongs to this payment. */
    number: z.string().max(20).optional(),
  }),
  answer: z.object({
    today: Day,
    timeZone: z.string(),
    /** For the shops, until the coffee is picked up or with the mail. */
    heldCents: Cents,
    goingOut: z.object({ cents: Cents, shops: z.number(), day: Day }),
    /** Set aside: what the shops send in, and what we do. */
    tax: z.object({ shopsCents: Cents, usCents: Cents }),
    ours: z.object({ cents: Cents, month: Month }),
    books: z.object({
      /** The last day that was compared. null: there was no money so far. */
      lastDay: Day.nullable(),
      checkedAt: Moment.nullable(),
      open: z.array(
        z.object({
          day: Day,
          /** So much is missing in our books. Below zero: they took it. */
          missingCents: Cents,
          differences: z.array(
            z.object({
              what: z.string(),
              ref: z.string(),
              theirsCents: Cents.nullable(),
              oursCents: Cents.nullable(),
            }),
          ),
        }),
      ),
    }),
    payouts: z.object({ on: z.boolean(), stoppedBy: z.string().nullable() }),
    /** Twelve months, and from where on the law wants us to send the tax ourselves. */
    states: z.array(
      z.object({ region: z.string(), soldCents: Cents, lineCents: Cents, weFile: z.boolean() }),
    ),
    /** Every month with an entry, the newest first. For the accountant's file. */
    months: z.array(Month),
    entries: z.array(Entry),
    next: z.string().nullable(),
  }),
});
export type OurMoneyPage = z.infer<typeof getOurMoney.answer>;

export const settleBooks = endpoint({
  id: "settleBooks",
  method: "POST",
  path: "/v1/admin/money/days/:day/settle",
  door: "us_everything",
  what: "One of us found out why a day differs. When no day is open any more, the payouts go on.",
  params: z.object({ day: Day }),
  body: z.object({
    note: z.string().trim().min(3).max(500),
    /** The difference goes into our books as our own cost or gain. */
    book: z.boolean(),
  }),
  answer: z.object({ payoutsGoOn: z.boolean() }),
});

export const getLedger = endpoint({
  id: "getLedger",
  method: "GET",
  path: "/v1/admin/ledger",
  door: "us",
  what: "Every entry of one month, for the accountant.",
  query: z.object({ month: Month }),
  answer: z.object({
    month: Month,
    timeZone: z.string(),
    entries: z.array(Entry),
  }),
});
