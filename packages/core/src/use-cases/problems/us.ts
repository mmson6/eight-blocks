import type { Payer } from "../../problems/handling";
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
      if (!["open", "second_look", "calling", "waits_for_customer"].includes(report.status)) {
        throw new Refused("changed_meanwhile", { status: report.status });
      }
      const answer = o.answer?.trim() || null;
      if (o.does === "no" && !answer) throw new Refused("invalid_request", { field: "answer" });
      const status = o.does === "no" ? "declined" : "approved";
      await tx.problems.decide(reportId, { status, by, costOn: o.pays, answer, at: now });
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
        pays: o.pays,
        by: system,
        signed: by,
        look: report.secondLookAt ? 2 : 1,
        now,
      });
      await tx.orders.note(order.id, "problem_decided", now, system, done.with);
      await mail(done.with === "new_bag" ? "problem_solved" : "refund");
    });
