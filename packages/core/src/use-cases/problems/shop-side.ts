import { holdLonger, holdUntil } from "../../orders/hold";
import type { UnitOfWork } from "../../ports/unit-of-work";
import { disagreeUntil, reportNow } from "../../problems/report-now";
import type { Clock } from "../../shared/clock";
import { localTime } from "../../shared/local-time";
import { NotFound, Refused } from "../../shared/refused";
import { SYSTEM, type Who } from "../../shared/who";
import { openDaysOf } from "../menu";
import { oneByOne } from "../one-by-one";
import { may } from "../orders/may";
import { givePostageBack, isWithTheBank } from "../orders/money-back";
import type { Member } from "../orders/shop";
import { sayInTalk } from "../talk";
import type { By, OrderRecord, Tx } from "../tx";
import { type ReportDeps, type ReportRecord, reportAndOrder } from "./report";
import { askTheMail, isSettled, moneyFor, newBagOrMoney } from "./solve";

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
    return oneByOne(due, (reportId) =>
      unit.run(SYSTEM, async (tx) => {
        if (!(await tx.problems.answerShop(reportId, { answer: "no_answer", note: null, by: null, at: now })))
          return 0;
        const found = await reportAndOrder(tx, reportId);
        await afterTheAnswer(tx, { ...found, answer: "no_answer", note: null, now });
        return 1;
      }),
    );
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
  if (reportNow(report).is !== "asks_shop") return;
  // While we asked they have got their money or another bag on another page.
  if (isSettled(order, o.affected)) return tx.problems.close(report.id, "no_answer", now);
  // Or somebody has found it: it was handed over, or they say that they have it.
  if (report.kind === "not_found" && order.status === "fulfilled")
    return tx.problems.close(report.id, "turned_up", now);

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
  if (answer === "was_here" || (await isWithTheBank(tx, order))) {
    // "It was them, I remember." Two people say two things, so one of us asks once more. The same if their bank has the money already.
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
    // While we asked, its last day may have gone by.
    const from = order.holdUntil && order.holdUntil > today ? order.holdUntil : today;
    await tx.orders.step(order, {
      to: may(order, "extend_hold", "us", now),
      event: "hold_extended",
      at: now,
      by: { kind: "system" },
      change: { holdUntil: holdLonger(from, order.shop.market.closedExtraDays, open) },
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
      if (report.agreedAt || report.disagreedAt) return;
      await tx.problems.shopSays(reportId, { agrees: true, note: null, photos: [], at: clock.now() });
    });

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
      const { report } = await ofShop(tx, m, reportId);
      if (report.disagreedAt) return;
      const until = disagreeUntil(report);
      if (!until) throw new Refused("too_late", { why: "not_charged" });
      if (localTime(now, report.timeZone).day > until) throw new Refused("too_late");
      const note = o.note.trim();
      if (note.length < 3) throw new Refused("invalid_request", { field: "note" });
      const photos = await tx.uploads.use(o.uploads, "evidence", now);
      await tx.problems.shopSays(reportId, { agrees: false, note, photos, at: now });
    });

/** The mail brought it back, and its bags still stand in the shop. `box`: how far the last one is. */
export const isBackHere = (order: Pick<OrderRecord, "status">, box: string | null): boolean =>
  box === "returned" && ["roasted", "ready"].includes(order.status);

/**
 * A box came back, and the bags in it are damaged (Web 7.20). The customer gets new ones from us, and the postage back if
 * they paid for sending it again. The shop was paid for the first bags, and we ask the mail for the money.
 */
export const makeBoxDamaged =
  ({ unit, clock }: ReportDeps) =>
  (m: Member, number: string): Promise<{ readonly solvedWith: "new_bag" | "refund" }> =>
    unit.run(whoIs(m), async (tx) => {
      const now = clock.now();
      const order = await tx.orders.get({ number });
      if (order.shop.id !== m.shopId) throw new NotFound("order");
      // Also after they said what should happen with it: the new label may not be printed yet.
      const box = await tx.boxes.last(order.id);
      if (!isBackHere(order, box?.status ?? null)) throw new Refused("too_late");
      const by: By = { kind: "roastery_member", userId: m.userId };
      const affected = { item: null, bags: order.items.reduce((n, i) => n + i.quantity, 0) };
      const { amount } = await moneyFor(tx, order, affected, "damaged_box");
      const { id: reportId } = await tx.problems.add({
        order,
        ...affected,
        kind: "damaged_box",
        wants: "new_bag",
        amount,
        note: null,
        photos: [],
        answers: {},
        status: "approved",
        decidedBy: "rule",
        costOn: "platform",
        phone: null,
        by,
        at: now,
      });
      await tx.orders.note(order.id, "problem_reported", now, by, "damaged_box");
      await askTheMail(tx, order, "damaged", now);
      const done = await newBagOrMoney(tx, {
        order,
        reportId,
        kind: "damaged_box",
        affected,
        wants: "new_bag",
        pays: "platform",
        by,
        signed: "rule",
        now,
      });
      await tx.orders.note(order.id, "problem_decided", now, { kind: "system" }, done.with);
      if (done.with === "new_bag")
        await givePostageBack(tx, order, { reason: "problem", by: "rule", now, reportId });
      await tx.outbox.add({
        kind: "email",
        email: done.with === "new_bag" ? "problem_solved" : "refund",
        about: { orderId: order.id, reportId },
      });
      return { solvedWith: done.with };
    });
