import { holdLonger, holdUntil } from "../../orders/hold";
import type { UnitOfWork } from "../../ports/unit-of-work";
import type { Clock } from "../../shared/clock";
import { localTime } from "../../shared/local-time";
import { daysBetween } from "../../shared/plain-date";
import { NotFound, Refused } from "../../shared/refused";
import { SYSTEM, type Who } from "../../shared/who";
import { openDaysOf } from "../menu";
import { may } from "../orders/may";
import type { Member } from "../orders/shop";
import { sayInTalk } from "../talk";
import type { By, OrderRecord, Tx } from "../tx";
import { type ReportDeps, type ReportRecord, reportAndOrder } from "./report";
import { newBagOrMoney } from "./solve";

// What a shop says to a problem (Web 7.13, 7.15, 14.2). The customer's answer never waits for it, except in the two cases
// in which only the shop can know: "they could not find my bag", and "that was not me".

const whoIs = (m: Member): Who => ({ kind: "user", userId: m.userId });

export type ShopAnswer = "mixed_up" | "still_here" | "was_here" | "no_answer";

async function ofShop(tx: Tx, m: Member, reportId: string) {
  const found = await reportAndOrder(tx, reportId);
  // Somebody of the team can be a customer elsewhere.
  if (found.order.shop.id !== m.shopId) throw new NotFound("report");
  return found;
}

/** "Is this bag on your shelf?" */
export const makeAnswerQuestion =
  ({ unit, clock }: ReportDeps) =>
  (
    m: Member,
    reportId: string,
    o: { readonly answer: Exclude<ShopAnswer, "no_answer">; readonly note: string | null },
  ): Promise<void> =>
    unit.run(whoIs(m), async (tx) => {
      const now = clock.now();
      const { report, order, affected } = await ofShop(tx, m, reportId);
      if (
        !(await tx.problems.answerShop(reportId, { answer: o.answer, note: o.note, by: m.userId, at: now }))
      ) {
        throw new Refused("too_late");
      }
      await tx.orders.note(
        order.id,
        "shop_answered",
        now,
        { kind: "roastery_member", userId: m.userId },
        o.answer,
      );
      await afterTheAnswer(tx, { report, order, affected, answer: o.answer, note: o.note, now });
    });

/** 24 hours without an answer: the customer is right. */
export const makeCloseShopQuestions =
  ({ unit, clock }: { readonly unit: UnitOfWork<Tx>; readonly clock: Clock }) =>
  async (): Promise<number> => {
    const now = clock.now();
    const due = await unit.run(SYSTEM, (tx) => tx.problems.unanswered(now));
    for (const reportId of due) {
      await unit.run(SYSTEM, async (tx) => {
        if (!(await tx.problems.answerShop(reportId, { answer: "no_answer", note: null, by: null, at: now })))
          return;
        const found = await reportAndOrder(tx, reportId);
        await afterTheAnswer(tx, { ...found, answer: "no_answer", note: null, now });
      });
    }
    return due.length;
  };

async function afterTheAnswer(
  tx: Tx,
  o: {
    readonly report: ReportRecord;
    readonly order: OrderRecord;
    readonly affected: Awaited<ReturnType<typeof reportAndOrder>>["affected"];
    readonly answer: ShopAnswer;
    readonly note: string | null;
    readonly now: Date;
  },
): Promise<void> {
  const { report, order, answer, now } = o;
  const system: By = { kind: "system" };
  const mail = (email: string, about: Record<string, string> = {}) =>
    tx.outbox.add({ kind: "email", email, about: { orderId: order.id, reportId: report.id, ...about } });
  if (report.status !== "waits_for_shop") return;

  if (answer === "still_here") {
    await backOnTheShelf(tx, order, now);
    await tx.problems.decide(report.id, {
      status: "approved",
      by: "rule",
      costOn: "roastery",
      answer: null,
      at: now,
    });
    await sayInTalk(tx, { reportId: report.id, author: "roastery", body: o.note?.trim() || "found_it", now });
    await mail("bag_found");
    return;
  }
  if (answer === "was_here") {
    // "It was them, I remember." Two people say two things, so one of us asks once more.
    await tx.problems.decide(report.id, { status: "open", by: null, costOn: null, answer: null, at: now });
    await mail("report_got");
    return;
  }
  // They mixed it up, or said nothing. A new bag, and "Cancel" on it brings the money instead.
  await tx.problems.decide(report.id, {
    status: "approved",
    by: "rule",
    costOn: "roastery",
    answer: null,
    at: now,
  });
  const done = await newBagOrMoney(tx, {
    order,
    reportId: report.id,
    kind: report.kind,
    affected: o.affected,
    wants: "new_bag",
    pays: "roastery",
    by: system,
    signed: "rule",
    now,
  });
  if (o.note?.trim() || answer === "mixed_up") {
    await sayInTalk(tx, { reportId: report.id, author: "roastery", body: o.note?.trim() || "mixed_up", now });
  }
  await tx.orders.note(order.id, "problem_decided", now, system, done.with);
  await mail(done.with === "new_bag" ? "problem_solved" : "refund");
  if (answer === "no_answer") await mail("shop_problem", { silent: "yes" });
}

/** The bag is there after all. It waits two more days, also when somebody had pressed "Handed over". */
async function backOnTheShelf(tx: Tx, order: OrderRecord, now: Date): Promise<void> {
  const open = openDaysOf(order.shop);
  const today = localTime(now, order.shop.timeZone).day;
  if (order.status === "ready") {
    await tx.orders.step(order, {
      to: may(order, "extend_hold", "us", now),
      event: "hold_extended",
      at: now,
      by: { kind: "system" },
      change: { holdUntil: holdLonger(order.holdUntil ?? today, 2, open) },
    });
    return;
  }
  await tx.orders.step(order, {
    to: may(order, "found_again", "us", now),
    event: "undone",
    at: now,
    by: { kind: "system" },
    note: "found_again",
    change: { fulfilledAt: null, holdUntil: holdUntil(today, order.shop.market.holdDays, open) },
  });
  await tx.orders.takeBackRelease(order.id);
}

/** "That is right" (Web 7.13). */
export const makeAgree =
  ({ unit, clock }: ReportDeps) =>
  (m: Member, reportId: string): Promise<void> =>
    unit.run(whoIs(m), async (tx) => {
      const { report } = await ofShop(tx, m, reportId);
      if (report.shopAgreedAt || report.shopDisagreedAt) return;
      await tx.problems.shopSays(reportId, { agrees: true, note: null, photos: [], at: clock.now() });
    });

/** So long after the decision a shop can say that it was different. */
export const DISAGREE_DAYS = 14;

/** "I disagree" (Web 7.15). The customer's answer stays. Only who pays can change. */
export const makeDisagree =
  ({ unit, clock }: ReportDeps) =>
  (
    m: Member,
    reportId: string,
    o: { readonly note: string; readonly uploads: readonly string[] },
  ): Promise<void> =>
    unit.run(whoIs(m), async (tx) => {
      const now = clock.now();
      const { report, order } = await ofShop(tx, m, reportId);
      if (report.shopDisagreedAt) return;
      if (report.costOn !== "roastery") throw new Refused("too_late", { why: "not_charged" });
      const zone = order.shop.timeZone;
      const since = daysBetween(
        localTime(report.decidedAt ?? report.createdAt, zone).day,
        localTime(now, zone).day,
      );
      if (since > DISAGREE_DAYS) throw new Refused("too_late");
      const note = o.note.trim();
      if (note.length < 3) throw new Refused("invalid_request", { field: "note" });
      const photos = await tx.uploads.use(o.uploads, "evidence", now);
      await tx.problems.shopSays(reportId, { agrees: false, note, photos, at: now });
    });
