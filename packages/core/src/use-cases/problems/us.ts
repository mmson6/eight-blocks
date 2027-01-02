import { HANDLING, type Payer } from "../../problems/handling";
import { needsUs, reportNow } from "../../problems/report-now";
import { Refused } from "../../shared/refused";
import { SYSTEM } from "../../shared/who";
import type { By } from "../tx";
import { type ReportDeps, reportAndOrder } from "./report";
import { newBagOrMoney } from "./solve";

export interface OurDecision {
  readonly does: "new_bag" | "refund" | "no" | "answered";
  readonly pays: Extract<Payer, "roastery" | "platform">;
  /** What the customer reads, in our words. */
  readonly answer: string | null;
}

/** One of us read it (Web 10.6). The same decision after "look again" may add something, never take away. */
export const makeDecideReport =
  ({ unit, clock }: ReportDeps) =>
  (by: string, reportId: string, o: OurDecision): Promise<void> =>
    unit.run(SYSTEM, async (tx) => {
      const now = clock.now();
      const { report, order, affected } = await reportAndOrder(tx, reportId);
      const state = reportNow(report);
      if (!needsUs(state)) throw new Refused("changed_meanwhile", { is: state.is });
      const answer = o.answer?.trim() || null;
      if (o.does === "no" && !answer) throw new Refused("invalid_request", { field: "answer" });
      // The page offers only what fits the kind: a question about the card is not solved with coffee.
      const gives = o.does === "new_bag" || o.does === "refund" ? o.does : null;
      if (gives && !HANDLING[report.kind].remedies.includes(gives))
        throw new Refused("invalid_request", { field: "does" });
      // When nobody should drink it, the money goes back before anybody has called.
      const look = report.secondLookAt ? 2 : 1;
      // And then "We cannot refund this one" would be wrong. What is left is an answer.
      if ((gives || o.does === "no") && (await tx.problems.hasGiven(reportId, look)))
        throw new Refused("too_late", { why: "given_already" });
      const status = o.does === "no" ? "declined" : "approved";
      // Taste, and anything about a card, is ours. A shop does not even hear of it.
      const pays = HANDLING[report.kind].roasterySees === "all" ? o.pays : "platform";
      await tx.problems.decide(reportId, { status, by, costOn: gives ? pays : null, answer, at: now });
      await tx.ourLog.write({
        by,
        what: "report_decided",
        about: { kind: "order", id: order.number },
        after: { does: o.does, kind: report.kind, ...(gives ? { pays } : {}) },
        at: now,
      });
      const system: By = { kind: "system" };
      const mail = (email: string) =>
        tx.outbox.add({
          kind: "email",
          email,
          about: { orderId: order.id, reportId, at: now.toISOString() },
        });
      if (o.does === "no") {
        await tx.orders.note(order.id, "problem_decided", now, system, "no");
        await mail("said_no");
        return;
      }
      if (o.does === "answered") {
        await tx.orders.note(order.id, "problem_decided", now, system, "answered");
        if (answer) await mail("problem_solved");
        return;
      }
      const done = await newBagOrMoney(tx, {
        order,
        reportId,
        kind: report.kind,
        affected,
        wants: o.does,
        pays,
        by: system,
        signed: by,
        look,
        now,
      });
      await tx.orders.note(order.id, "problem_decided", now, system, done.with);
      await mail(done.with === "new_bag" ? "problem_solved" : "refund");
    });
