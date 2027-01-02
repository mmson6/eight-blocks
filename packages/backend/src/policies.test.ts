import { GIFT_DAYS, KEEP_DAYS } from "@eightblocks/core";
import { GIFT_DAYS_IN_WORDS, PRIVACY } from "@eightblocks/words";
import { describe, expect, it } from "vitest";

// "Every line here is in the policy, in plain words" (docs/JOBS_AND_MESSAGES.md, part 5). A promise and the job that keeps
// it are written in two places, so a machine compares them.

const rows = new Map(PRIVACY.flatMap((part) => part.rows ?? []));
const DAYS = { day: 1, month: 30.4375, year: 365.25 } as const;
/** The first length of time in a sentence, in days. */
const said = (what: string): number => {
  const m = /(\d+) (day|month|year)s?/.exec(rows.get(what) ?? "");
  if (!m) throw new Error(`The policy does not say how long: ${what}`);
  return Number(m[1]) * DAYS[m[2] as keyof typeof DAYS];
};

describe("the privacy policy", () => {
  it.each([
    ["Orders and payments", "names_on_orders"],
    ["A checkout that you did not finish", "checkouts_nobody_paid"],
    ["A regular order that you stopped, and what you agreed to", "stopped_regulars"],
    ["That you want to hear when something is back or opens", "tell_me_when"],
    ["What we have told you, so you do not hear it twice", "what_they_heard"],
    ["Where a gift went, and the email of your friend", "gift_addresses"],
    ["Emails that we sent", "messages"],
    ["What you wrote to us, and our answers", "questions"],
    ["Photos of a problem", "problem_photos"],
    ["What we told you in the app", "notices"],
    ["The phone that shows our notices", "phones"],
    ["That you stood at a counter", "arrivals"],
    ["An order in your wallet, and the phone that has it", "wallets"],
    ["When and where you signed in", "sign_ins"],
    ["The code made from a card and an address", "card_codes"],
    ["Who opened a page of a roastery", "page_views"],
    ["How often something was asked for, against misuse", "counts"],
    ["What our servers write down, also when a page of ours breaks", "mistakes"],
    ["For cafés and offices: orders and invoices", "old_businesses"],
    ["For cafés and offices: an account that never got a bag", "quiet_businesses"],
    ["For roasteries: license, agreement, yearly answers", "papers_of_shops"],
  ] as const)("promises what the nightly job does: %s", (what, kind) => {
    expect(said(what)).toBeCloseTo(KEEP_DAYS[kind], 5);
  });

  it("says how long a friend has to answer", () => {
    expect(GIFT_DAYS_IN_WORDS).toBe(GIFT_DAYS);
  });

  it("promises seven years for photos about food safety", () => {
    expect(rows.get("Photos of a problem")).toContain("7 years");
    expect(KEEP_DAYS.safety_photos).toBeCloseTo(7 * DAYS.year, 5);
  });
});
