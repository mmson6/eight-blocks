import { QUIET_SETUP_DAYS, type QuietSetup, type SetupStep } from "../../directory/setup-steps";
import { NOTICE_DAYS } from "../../pricing/fee-change";
import { atLocal, localTime } from "../../shared/local-time";
import { addDays, addMonths, daysBetween, type PlainDate, plainDate, weekday } from "../../shared/plain-date";
import { SYSTEM } from "../../shared/who";
import { oneByOne } from "../one-by-one";
import { MAIL_HEALTH_DAYS, tooManyCameBack } from "./came-back";
import { onceADay, type TellingDeps } from "./once-a-day";

// What shops hear by itself besides their orders: one email a day instead of one for each order, a set-up that stopped
// halfway, a plan that ends, the yearly form, and for pages without orders how many people looked.

export interface GettingReady {
  readonly shopId: string;
  readonly left: readonly SetupStep[];
  /** It has asked to open, and we look at it or have said yes. Nobody has to hurry it. */
  readonly waitsForUs: boolean;
  readonly seen: string;
  readonly quiet: QuietSetup | null;
}

/** From which amount and how many payments on a payment company has to send the yearly form (1099-K). */
export interface FormRule {
  /** A state, or "US". Either one is enough. */
  readonly region: string;
  readonly aboveCents: number;
  readonly payments: number;
}
export interface SoldInAYear {
  readonly shopId: string;
  readonly region: string;
  readonly grossCents: number;
  readonly payments: number;
}

export interface ShopNews {
  /** Shops with somebody who wants one email a day. */
  wantDaily(): Promise<{ readonly shopId: string; readonly timeZone: string }[]>;
  /** Did anybody pay between these moments? */
  hadOrders(shopId: string, from: Date, until: Date): Promise<boolean>;
  gettingReady(marketId: string): Promise<GettingReady[]>;
  keepSetup(shopId: string, quiet: QuietSetup): Promise<void>;
  /** Plans with a last day before this one, that a dearer one follows. */
  plansThatEnd(
    marketId: string,
    now: Date,
    before: Date,
  ): Promise<{ readonly id: string; readonly shopId: string }[]>;
  /** Pages without orders at which somebody looked, with an address that is public. */
  lookedAt(marketId: string, from: PlainDate, until: PlainDate): Promise<string[]>;
  soldIn(marketId: string, year: number): Promise<SoldInAYear[]>;
  formRules(year: number): Promise<FormRule[]>;
}

/** After the last order-by time of most shops. */
export const DAILY_AT = 18 * 60 + 15;
const DAILY_UNTIL = 21 * 60;

/** Web 5.12, for whoever does not want an email for each order. */
export function makeTellOrdersOfTheDay({ unit, clock }: TellingDeps) {
  return async (): Promise<number> => {
    const now = clock.now();
    const shops = await unit.run(SYSTEM, (tx) => tx.shopNews.wantDaily());
    return oneByOne(shops, async ({ shopId, timeZone }) => {
      const { day, minutes } = localTime(now, timeZone);
      if (minutes < DAILY_AT || minutes >= DAILY_UNTIL) return 0;
      return unit.run(SYSTEM, async (tx) => {
        if (!(await tx.once(`orders_of_the_day:${shopId}:${day}`))) return 0;
        const until = atLocal(day, DAILY_AT, timeZone);
        const from = atLocal(addDays(day, -1), DAILY_AT, timeZone);
        if (!(await tx.shopNews.hadOrders(shopId, from, until))) return 0;
        await tx.outbox.add({
          kind: "email",
          email: "orders_of_the_day",
          about: { roasteryId: shopId, from: from.toISOString(), until: until.toISOString() },
        });
        return 1;
      });
    });
  };
}

/** Should somebody hear "Three steps left" today? And what is remembered about it. */
export function quietSetup(
  s: Pick<GettingReady, "seen" | "quiet" | "waitsForUs">,
  today: PlainDate,
): { readonly write: boolean; readonly keep: QuietSetup } {
  const { quiet } = s;
  if (!quiet || quiet.seen !== s.seen) {
    // The two letters are for the whole way. Whoever goes on after the first one gets the second only much later.
    return {
      write: false,
      keep: {
        seen: s.seen,
        since: today,
        letters: quiet?.letters ?? 0,
        lastLetterOn: quiet?.lastLetterOn ?? null,
      },
    };
  }
  const still = daysBetween(quiet.since, today);
  const sinceLetter = quiet.lastLetterOn === null ? null : daysBetween(quiet.lastLetterOn, today);
  const due =
    quiet.letters === 0
      ? still >= QUIET_SETUP_DAYS.first
      : quiet.letters === 1 &&
        sinceLetter !== null &&
        sinceLetter >= QUIET_SETUP_DAYS.second &&
        still >= QUIET_SETUP_DAYS.first;
  if (!due || s.waitsForUs) return { write: false, keep: quiet };
  return { write: true, keep: { ...quiet, letters: quiet.letters + 1, lastLetterOn: today } };
}

/** Ten in the morning: what an owner reads with a coffee, not between two orders. */
const CALM = { from: 10, until: 14 };

/** A set-up that stopped halfway (Web 5.39), and a plan that ends in thirty days (5.27). */
export function makeTellShops(deps: TellingDeps) {
  return (): Promise<number> =>
    onceADay(deps, "shops", CALM, async ({ tx, marketId, day, now }) => {
      let sent = 0;
      for (const s of await tx.shopNews.gettingReady(marketId)) {
        const { write, keep } = quietSetup(s, day);
        await tx.shopNews.keepSetup(s.shopId, keep);
        if (!write) continue;
        await tx.outbox.add({
          kind: "email",
          email: "steps_left",
          about: { roasteryId: s.shopId, letter: String(keep.letters) },
        });
        sent += 1;
      }
      // One day more than we promise, so the letter is there thirty full days before.
      const before = new Date(now.getTime() + (NOTICE_DAYS + 1) * 86_400_000);
      for (const plan of await tx.shopNews.plansThatEnd(marketId, now, before)) {
        if (!(await tx.once(`plan_ends:${plan.id}`))) continue;
        await tx.outbox.add({
          kind: "email",
          email: "fee_changes",
          about: { roasteryId: plan.shopId, assignmentId: plan.id },
        });
        sent += 1;
      }
      if (day === firstWorkdayOfFebruary(day))
        sent += await tellAboutForms(tx, marketId, Number(day.slice(0, 4)) - 1);
      return sent;
    });
}

/** By January 31 the form has to be there, so on the next working day nobody waits for it in vain. */
export function firstWorkdayOfFebruary(day: PlainDate): PlainDate {
  let on = plainDate(`${day.slice(0, 4)}-02-01`);
  while (weekday(on) === 0 || weekday(on) === 6) on = addDays(on, 1);
  return on;
}

/** Does the law want a 1099-K for this shop? The country's rule or the state's, whichever comes first. */
export const getsForm = (sold: SoldInAYear, rules: readonly FormRule[]): boolean =>
  rules.some(
    (r) =>
      (r.region === "US" || r.region === sold.region) &&
      sold.grossCents > r.aboveCents &&
      sold.payments >= r.payments,
  );

async function tellAboutForms(
  tx: Parameters<Parameters<typeof onceADay>[3]>[0]["tx"],
  marketId: string,
  year: number,
): Promise<number> {
  const rules = await tx.shopNews.formRules(year);
  const shops = (await tx.shopNews.soldIn(marketId, year)).filter((s) => getsForm(s, rules));
  for (const { shopId } of shops) {
    await tx.outbox.add({
      kind: "email",
      email: "tax_form_ready",
      about: { roasteryId: shopId, year: String(year) },
    });
  }
  return shops.length;
}

/** These addresses stood on websites, and some are old. So a few each morning, and somebody can stop before too many come back. */
export const REPORTS_A_DAY = 20;
/** After the middle of the month nobody wants to read about the last one. */
const REPORTS_UNTIL = 15;

/** From the 1st of the month on: "37 people looked at your page in March" (Web 5.14). Nobody hears about a zero. */
export function makeTellListings(deps: TellingDeps) {
  return (): Promise<number> =>
    onceADay(deps, "listings", { from: 8, until: 14 }, async ({ tx, marketId, day, now }) => {
      if (Number(day.slice(8)) > REPORTS_UNTIL) return 0;
      const weekAgo = new Date(now.getTime() - MAIL_HEALTH_DAYS * 86_400_000);
      if (tooManyCameBack(await tx.telling.howMailGoes(weekAgo))) return 0;
      const first = plainDate(`${day.slice(0, 7)}-01`);
      const from = addMonths(first, -1);
      const month = from.slice(0, 7);
      let sent = 0;
      for (const listingId of await tx.shopNews.lookedAt(marketId, from, first)) {
        if (sent === REPORTS_A_DAY) break;
        if (!(await tx.once(`how_many_looked:${listingId}:${month}`))) continue;
        await tx.outbox.add({ kind: "email", email: "how_many_looked", about: { listingId, month } });
        sent += 1;
      }
      return sent;
    });
}
