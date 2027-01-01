import type { App } from "@eightblocks/backend";
import {
  addOwnProblem,
  agreeWithProblem,
  answerShopQuestion,
  disagreeWithProblem,
  done,
  getQuality,
  getShopProblem,
  getShopStop,
  listShopProblems,
  lookAtBatch,
  reopenBatch,
  sendShopPhoto,
  stopBatch,
  tickStopStep,
} from "@eightblocks/contracts";
import { cents, plainDate, Refused } from "@eightblocks/core";
import * as w from "@eightblocks/words";
import type { Open } from "../open";
import { iso, isoOrNull, photoOf, sent } from "../views";
import { atWork } from "./work";
import { itemsOf } from "./work-lines";

// What went wrong with an order of a shop, and a batch that it stops (Web 14).

export function workProblemRoutes(open: Open, app: App) {
  const { problems } = app.pages;

  open(listShopProblems, async (call) => {
    const { at } = atWork(call);
    const p = await problems.list(at);
    return {
      since: p.since,
      orders: p.orders,
      shopPaidCents: at.can.numbers ? p.shopPaid : null,
      wePaidCents: p.wePaid,
      stops: p.stops,
      questions: p.questions.map((q) => ({
        id: q.id,
        name: w.shortName(q.name),
        kind: q.kind,
        handedOverAt: isoOrNull(q.handedOverAt),
        answerBy: iso(q.answerBy),
      })),
      problems: p.problems.map(({ cost, name, ...x }) => ({
        ...x,
        state: sent(x.state),
        name: name && w.shortName(name),
        costCents: at.can.numbers ? cost : null,
      })),
    };
  });

  open(getShopProblem, async (call) => {
    const { at } = atWork(call);
    const p = await problems.one(at, call.params.id);
    const money = at.can.numbers;
    return {
      id: p.id,
      kind: p.kind,
      state: sent(p.state),
      number: p.order.number,
      name: w.shortName(p.name),
      at: iso(p.at),
      note: p.note,
      photos: await Promise.all(p.photos.map((key) => app.files.link(key))),
      items: itemsOf(app, { order: { items: p.items }, coffees: p.coffees, held: new Set() }),
      coffee: p.item?.name ?? p.order.items[0]?.name ?? null,
      photo: photoOf(app, p.coffee),
      bags: p.bags,
      newBag: p.newBag,
      refundCents: money ? p.refund : null,
      pays: p.pays,
      costCents: money ? p.cost : null,
      labelCents: money ? p.label : null,
      commissionBackCents: money ? p.commissionBack : null,
      paidOn: p.paidOn,
      disagreeBy: p.disagreeBy && p.disagreeBy >= p.today ? p.disagreeBy : null,
      mayAnswer: p.mayAnswer,
      agreedAt: isoOrNull(p.agreedAt),
      disagreedNote: p.disagreedNote,
      settledText: p.settledText,
      silentUntil: isoOrNull(p.silentUntil),
      question: p.question && {
        handedOver: p.question.handedOver && {
          ...p.question.handedOver,
          at: iso(p.question.handedOver.at),
        },
        sameName: p.question.sameName.map((x) => ({ ...x, name: w.shortName(x.name), at: iso(x.at) })),
        nextRoast: p.question.nextRoast,
      },
    };
  });

  open(agreeWithProblem, async (call) => {
    await app.agree(atWork(call).member, call.params.id);
    return done;
  });

  open(disagreeWithProblem, async (call) => {
    await app.disagree(atWork(call).member, call.params.id, {
      note: call.body.note,
      uploads: call.body.photos,
    });
    return done;
  });

  open(answerShopQuestion, async (call) => {
    await app.answerQuestion(atWork(call).member, call.params.id, {
      answer: call.body.answer,
      note: call.body.note || null,
    });
    return done;
  });

  open(sendShopPhoto, async (call) => {
    const { at } = atWork(call);
    if (!Buffer.isBuffer(call.request.body)) throw new Refused("invalid_request", { field: "photo" });
    const { id, url } = await app.sendPicture(
      call.who,
      "evidence",
      new Uint8Array(call.request.body),
      at.shopId,
    );
    return { id, url };
  });

  open(addOwnProblem, async (call) => {
    const b = call.body;
    return app.addOwnProblem(atWork(call).member, {
      place: b.place,
      on: plainDate(b.on),
      kind: b.kind,
      productId: b.product ?? null,
      roastedOn: b.roastedOn ? plainDate(b.roastedOn) : null,
      solvedWith: b.solvedWith,
      cost: cents(b.costCents),
      note: b.note || null,
    });
  });

  open(getQuality, async (call) => problems.quality(atWork(call).at));

  open(lookAtBatch, async (call) => {
    const { at } = atWork(call);
    const { product, roasted } = call.query;
    const b = await problems.batch(at, {
      product: product ?? null,
      roasted: roasted ? plainDate(roasted) : null,
    });
    return {
      roasts: b.roasts,
      chosen: b.chosen && {
        product: b.chosen.product,
        coffee: b.chosen.coffee,
        roastedOn: b.chosen.roastedOn,
        shelf: b.chosen.shelf,
        bags: b.chosen.bags,
        people: b.chosen.people,
        cents: at.can.numbers ? b.chosen.paid : null,
        website: b.chosen.website,
        wholesale: b.chosen.wholesale,
        businesses: b.chosen.businesses,
        cafesHave: b.chosen.cafesHave,
        cafesCents: at.can.numbers ? b.chosen.cafesCents : null,
        counter: b.chosen.counter,
      },
    };
  });

  open(stopBatch, async (call) => {
    const b = call.body;
    return app.stopBatch(atWork(call).member, {
      productId: b.product,
      roastedOn: plainDate(b.roastedOn),
      batchNumbers: [],
      kind: b.kind,
      message: b.message,
    });
  });

  open(getShopStop, async (call) => {
    const { at } = atWork(call);
    const { timeZone: _, refunded, ...s } = await problems.stop(at, call.params.id);
    return {
      ...s,
      boxes: s.boxes.map((b) => ({ ...b, name: w.shortName(b.name) })),
      stoppedAt: iso(s.stoppedAt),
      toldAt: isoOrNull(s.toldAt),
      reopenedAt: isoOrNull(s.reopenedAt),
      refundCents: at.can.numbers ? refunded : null,
      steps: s.steps.map((x) => ({ ...x, at: isoOrNull(x.at) })),
    };
  });

  open(reopenBatch, async (call) => {
    const { at } = atWork(call);
    await app.reopenBatch(at.who, at.shopId, call.params.id);
    return done;
  });

  open(tickStopStep, async (call) => {
    await app.tickStopStep(atWork(call).member, call.params.id, call.params.step, {
      done: call.body.done,
      note: call.body.note ?? null,
    });
    return done;
  });
}
