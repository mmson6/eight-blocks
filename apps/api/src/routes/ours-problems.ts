import type { App } from "@eightblocks/backend";
import {
  acceptDispute,
  answerDispute,
  boxClaimAnswered,
  boxClaimSent,
  closeOurStop,
  countDayAgain,
  decideReport,
  done,
  excuseDay,
  getOurProblem,
  getOurQuality,
  getOurStop,
  listDisputes,
  listLostBoxes,
  listOurProblems,
  noteCall,
  putDisputeOn,
  reopenOurStop,
  settleDisagreement,
  stopForReport,
  tellAboutStop,
} from "@eightblocks/contracts";
import { plainDate } from "@eightblocks/core";
import type { Open } from "../open";
import { iso, isoOrNull, photoOf, sent } from "../views";
import { oneOfUs } from "./ours-day";

/** Problems, banks, stopped roasts and lost boxes, for us (Web 10.5, 10.6, 10.24, 10.25, 10.27). */
export function oursProblemRoutes(open: Open, app: App) {
  const pages = app.pages.oursProblems;
  /** Pictures of customers are private. Their addresses end after a short time. */
  const pictures = (keys: readonly string[]) => Promise.all(keys.map((key) => app.files.link(key)));

  open(listOurProblems, async ({ query }) => {
    const p = await pages.list(query);
    return {
      now: iso(p.now),
      today: p.today,
      timeZone: p.timeZone,
      open: p.open,
      disputes: p.disputes,
      boxes: p.boxes,
      rules: { autoUpToCents: p.rules.autoUpTo, personFromReports: p.rules.personFromReports },
      problems: p.problems.map((x) => ({
        id: x.id,
        kind: x.kind,
        number: x.number,
        shop: { slug: x.slug, name: x.shop },
        name: x.name,
        at: iso(x.at),
        nth: x.nth,
        wants: x.wants,
        cents: x.cents,
        state: sent(x.state),
        pays: x.pays,
      })),
      more: p.more,
      stops: p.stops.map((s) => ({ ...s, at: iso(s.at) })),
    };
  });

  open(getOurProblem, async ({ params }) => {
    const { onMenu, could, customer, decided, ...p } = await pages.one(params.id);
    return {
      ...p,
      state: sent(p.state),
      now: iso(p.now),
      coffee: p.coffee && { ...p.coffee, photo: photoOf(app, onMenu) },
      first: { ...p.first, photos: await pictures(p.first.photos), at: iso(p.first.at) },
      second: p.second && { ...p.second, photos: await pictures(p.second.photos), at: iso(p.second.at) },
      customer: {
        id: customer.id,
        name: customer.name,
        email: customer.email,
        orders: customer.orders,
        spentCents: customer.spent,
        last90: customer.last90,
      },
      shopAnswer: p.shopAnswer && { ...p.shopAnswer, at: isoOrNull(p.shopAnswer.at) },
      could: {
        refundCents: could.refund,
        newBag: could.newBag && { ...could.newBag, pickupFrom: isoOrNull(could.newBag.pickupFrom) },
        givenCents: could.given,
        pays: could.pays,
        canBeShop: could.canBeShop,
      },
      decided: decided && { ...decided, at: iso(decided.at) },
      disagreement: p.disagreement && {
        note: p.disagreement.note,
        photos: await pictures(p.disagreement.photos),
        at: iso(p.disagreement.at),
        settled: p.disagreement.settled && {
          shopWasRight: p.disagreement.settled.shopWasRight,
          text: p.disagreement.settled.text,
          at: iso(p.disagreement.settled.at),
          backCents: p.disagreement.settled.back,
        },
      },
    };
  });

  open(decideReport, async (call) => {
    const { does, pays, answer } = call.body;
    await app.decideReport(oneOfUs(call).email, call.params.id, { does, pays, answer: answer ?? null });
    return done;
  });
  open(settleDisagreement, async (call) => app.settleDisagreement(oneOfUs(call), call.params.id, call.body));

  // ---- Banks ----------------------------------------------------------------------------------------

  open(listDisputes, async () => {
    const page = await pages.disputes();
    return {
      now: iso(page.now),
      today: page.today,
      timeZone: page.timeZone,
      disputes: page.disputes.map(({ facts, ...d }) => ({
        id: d.id,
        number: d.number,
        reason: d.reason,
        status: d.status,
        cents: d.cents,
        at: iso(d.at),
        respondBy: isoOrNull(d.respondBy),
        paidAt: iso(facts.paidAt),
        card: facts.card,
        customer: facts.customer,
        orders: facts.orders.map((o) => ({
          number: o.number,
          shop: o.shop,
          timeZone: o.timeZone,
          get: o.get,
          bags: [...o.bags],
          paidCents: o.paid,
          refundedCents: o.refunded,
          pickupAt: o.pickupAt,
          handedOver: o.handedOver && { ...o.handedOver, at: iso(o.handedOver.at) },
          toldAt: isoOrNull(o.toldAt),
          saidNotMe: o.saidNotMe,
          shipped: o.shipped && {
            ...o.shipped,
            at: isoOrNull(o.shipped.at),
            deliveredAt: isoOrNull(o.shipped.deliveredAt),
          },
          openReport: o.openReport,
        })),
        strength: d.strength,
        costs: d.costs,
        answered: d.answered && { ...d.answered, at: iso(d.answered.at) },
        costOn: d.costOn,
      })),
    };
  });
  open(answerDispute, async (call) => {
    await app.ourDisputes.answer(oneOfUs(call), call.params.id, call.body.text);
    return done;
  });
  open(acceptDispute, async (call) => {
    await app.ourDisputes.accept(oneOfUs(call), call.params.id);
    return done;
  });
  open(putDisputeOn, async (call) => {
    await app.ourDisputes.costOn(oneOfUs(call), call.params.id, call.body);
    return done;
  });

  // ---- The whole picture ----------------------------------------------------------------------------

  open(getOurQuality, async () => {
    const q = await pages.quality();
    return {
      from: q.from,
      until: q.until,
      orders: q.orders,
      problems: q.problems,
      byItself: q.byItself,
      firstAnswerMinutes: q.firstAnswer,
      paid: q.paid,
      kinds: q.kinds,
      shops: q.shops,
      cities: q.cities,
      excused: q.excused,
      rateFrom: q.rateFrom,
    };
  });
  open(excuseDay, async (call) => {
    const { city, day } = call.params;
    await app.ourExcuses.excuse(oneOfUs(call), { city, day: plainDate(day), ...call.body });
    return done;
  });
  open(countDayAgain, async (call) => {
    const { city, day } = call.params;
    await app.ourExcuses.countAgain(oneOfUs(call), { city, day: plainDate(day) });
    return done;
  });

  // ---- A roast that nobody should drink -------------------------------------------------------------

  open(getOurStop, async ({ params }) => {
    const s = await pages.stop(params.id);
    return {
      ...s,
      now: iso(s.now),
      stoppedAt: iso(s.stoppedAt),
      toldAt: isoOrNull(s.toldAt),
      reopenedAt: isoOrNull(s.reopenedAt),
      closed: s.closed && { ...s.closed, at: iso(s.closed.at) },
      authorityToldAt: isoOrNull(s.authorityToldAt),
      reports: await Promise.all(
        s.reports.map(async (r) => ({ ...r, photos: await pictures(r.photos), at: iso(r.at) })),
      ),
      done: s.done.map((d) => ({ ...d, at: iso(d.at) })),
      shopDid: s.shopDid.map((d) => ({ ...d, at: iso(d.at) })),
      refundCents: s.refund,
    };
  });
  open(tellAboutStop, async (call) => {
    await app.ourStops.tell(oneOfUs(call), call.params.id, call.body.message);
    return done;
  });
  open(reopenOurStop, async (call) => {
    await app.ourStops.reopen(oneOfUs(call), call.params.id, call.body.because);
    return done;
  });
  open(closeOurStop, async (call) => {
    await app.ourStops.close(oneOfUs(call), call.params.id, call.body.cause);
    return done;
  });
  open(noteCall, async (call) => {
    await app.ourStops.called(oneOfUs(call), call.params.id, call.body.who, call.body.report ?? null);
    return done;
  });
  open(stopForReport, async (call) => app.ourStops.fromReport(oneOfUs(call), call.params.id, call.body));

  // ---- Boxes the mail lost --------------------------------------------------------------------------

  open(listLostBoxes, async () => {
    const b = await pages.boxes();
    return {
      today: b.today,
      timeZone: b.timeZone,
      toGetBackCents: b.toGetBack,
      boxes: await Promise.all(
        b.boxes.map(async (x) => ({
          id: x.id,
          number: x.number,
          kind: x.kind,
          trackingNumber: x.tracking,
          sentOn: x.sentOn,
          lastSeenOn: x.lastSeenOn,
          worthCents: x.worth,
          from: x.from,
          until: x.until,
          proof: {
            to: x.proof.to,
            bags: x.proof.bags,
            paidCents: x.proof.paid,
            photos: await pictures(x.proof.photos),
          },
          claimed: x.claimed && { ...x.claimed, at: iso(x.claimed.at) },
          answer: x.answer && { paidCents: x.answer.paid, at: iso(x.answer.at) },
        })),
      ),
    };
  });
  open(boxClaimSent, async (call) => {
    await app.ourBoxes.sent(oneOfUs(call), call.params.id);
    return done;
  });
  open(boxClaimAnswered, async (call) => {
    await app.ourBoxes.answered(oneOfUs(call), call.params.id, call.body.paidCents);
    return done;
  });
}
