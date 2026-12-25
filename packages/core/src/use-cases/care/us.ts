import { type Place, type TaxRate, townsToLookUp } from "../../pricing/tax-rate";
import type { Cents } from "../../shared/money";
import { addDays, type PlainDate, plainDate } from "../../shared/plain-date";
import { SYSTEM } from "../../shared/who";
import type { TellingDeps } from "../telling/once-a-day";
import type { Tx } from "../tx";

// What we have to do ourselves, and by when (docs/JOBS_AND_MESSAGES.md, part 2): boxes that the mail lost, the tax rates of
// the towns, sales near the line at which the law wants something else, and the holidays of the mail.

export interface ClaimToSend {
  readonly id: string;
  readonly from: PlainDate;
  readonly until: PlainDate;
}

export interface Reminders {
  /** Lost and damaged boxes that nobody has claimed at the carrier yet. */
  claimsToSend(on: PlainDate): Promise<ClaimToSend[]>;
  /** Towns with a shop that sells or gets ready to, and every rate we have looked up. */
  towns(): Promise<{ readonly open: readonly Place[]; readonly rates: readonly TaxRate[] }>;
  /** Sold through us in each state in these days, and from what sum on a marketplace has to collect the tax itself. */
  soldByState(
    from: PlainDate,
    until: PlainDate,
  ): Promise<{ readonly region: string; readonly sold: Cents; readonly line: Cents }[]>;
  /** The last holiday of the mail that somebody typed in. */
  lastHoliday(): Promise<PlainDate | null>;
}

/** So many days before the last day on which the carrier takes a claim we hear about it once more. */
const CLAIM_WARNING_DAYS = 10;
/** So many days before a new tax rate counts, a town that nobody looked up is urgent. */
const TOWN_WARNING_DAYS = 5;
/** From this share of the line on we hear about it every month. It takes time to register with a state. */
const NEAR_THE_LINE = 0.8;

const alarm = (tx: Tx, about: Readonly<Record<string, string>>) => tx.outbox.add({ kind: "alarm", about });

/** The next day on which towns change their rates. */
export function nextRateDay(today: PlainDate): PlainDate {
  const year = Number(today.slice(0, 4));
  return plainDate(today < `${year}-07-01` ? `${year}-07-01` : `${year + 1}-01-01`);
}

/** Every morning. Each thing is said once, or once a day when it cannot wait. */
export const makeRemindUs =
  ({ unit, clock }: TellingDeps) =>
  (): Promise<void> =>
    unit.run(SYSTEM, async (tx) => {
      const today = plainDate(clock.now().toISOString().slice(0, 10));

      for (const c of await tx.reminders.claimsToSend(today)) {
        const isLate = addDays(c.until, -CLAIM_WARNING_DAYS) <= today;
        if (await tx.once(`carrier_claim:${c.id}:${isLate ? "late" : "first"}`)) {
          await alarm(tx, { what: isLate ? "claim_late" : "claim_can_go", id: c.id });
        }
      }

      const { open, rates } = await tx.reminders.towns();
      const missing = townsToLookUp(rates, open, today);
      if (missing.length > 0) {
        const urgent = addDays(nextRateDay(today), -TOWN_WARNING_DAYS) <= today;
        const names = missing.map((t) => t.town).sort();
        const key = urgent ? `tax_towns:${today}` : `tax_towns:${names.join(",")}:${nextRateDay(today)}`;
        if (await tx.once(key)) {
          await alarm(tx, {
            what: urgent ? "tax_towns_now" : "tax_towns",
            towns: names.join(", "),
            until: nextRateDay(today),
          });
        }
      }

      if (today.endsWith("-01")) {
        const states = await tx.reminders.soldByState(addDays(today, -365), today);
        for (const s of states.filter((x) => x.sold >= x.line * NEAR_THE_LINE)) {
          await alarm(tx, { what: "near_the_line", region: s.region, month: today.slice(0, 7) });
        }
      }

      // Boxes that leave before Christmas arrive after New Year, so next year's list is needed in December.
      const year = Number(today.slice(0, 4));
      const last = await tx.reminders.lastHoliday();
      if (today.slice(5) >= "12-01" && (last === null || last < `${year + 1}-01-01`)) {
        const key = `mail_holidays:${year + 1}:${today.slice(0, 7)}-${Math.floor(Number(today.slice(8)) / 8)}`;
        if (await tx.once(key)) await alarm(tx, { what: "mail_holidays", year: String(year + 1), on: today });
      }
    });
