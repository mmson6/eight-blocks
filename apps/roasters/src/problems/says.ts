import type { AnswerOf, getQuality } from "@eightblocks/contracts";
import { givenFrom, isCostKnown } from "@eightblocks/core/live";
import * as w from "@eightblocks/words";
import type { Problem } from "./one";

type Quality = AnswerOf<typeof getQuality>;

/** Whose mistake it was, and what it costs. Staff reads the first half only. */
export function costLine(
  p: Pick<Problem, "pays" | "costCents" | "labelCents" | "commissionBackCents" | "state" | "paidOn">,
  today: string,
): { readonly title: string; readonly sub?: string } | null {
  const { state } = p;
  if (state.is === "nothing") return { title: "It costs you nothing" };
  if (!p.pays || !isCostKnown(state)) return null;
  if (p.pays !== "roastery") return { title: "It costs you nothing", sub: w.WHOSE_MISTAKE[p.pays] };
  if (p.costCents === null) return { title: w.WHOSE_MISTAKE.roastery };
  const more = [
    p.commissionBackCents ? `${w.usd(p.commissionBackCents)} of our share comes back to you.` : null,
    p.paidOn && (p.costCents > 0 || p.labelCents) ? `From your payout on ${w.day(p.paidOn, today)}.` : null,
  ].filter(Boolean);
  const title =
    givenFrom(state) === "new_bag"
      ? p.labelCents
        ? `It costs you the bag and a ${w.usd(p.labelCents)} label`
        : "It costs you the new bag, nothing else"
      : p.costCents > 0
        ? `It costs you ${w.usd(p.costCents)}`
        : "It costs you nothing";
  return more.length > 0 ? { title, sub: more.join(" ") } : { title };
}

/** What only somebody at the shelf knows (7.2). It stands on the first page, and above the buttons that answer it. */
export const asksAbout = (kind: string, first: string): string =>
  kind === "given_to_someone_else"
    ? `Who picked up ${first}’s bag?`
    : `Is ${first}’s bag still on your shelf?`;

/** "1.4 problems in 100 orders". With few orders it says how many, because a share would say nothing. */
export function rateOf(q: Pick<Quality, "months">): { readonly n: string; readonly of: string } {
  const problems = q.months.reduce((n, m) => n + m.problems, 0);
  const orders = q.months.reduce((n, m) => n + m.orders, 0);
  return orders < w.ENOUGH_FOR_A_SHARE
    ? { n: String(problems), of: `${problems === 1 ? "problem" : "problems"} in ${w.count(orders, "order")}` }
    : { n: ((problems / orders) * 100).toFixed(1), of: "problems in 100 orders" };
}
