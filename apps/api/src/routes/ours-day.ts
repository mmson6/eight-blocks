import type { App } from "@eightblocks/backend";
import {
  amIOneOfUs,
  answerLetter,
  changePoints,
  deleteAnswer,
  deleteCustomer,
  doForCustomer,
  done,
  findCustomers,
  finishLetter,
  getCustomer,
  getLetter,
  getOurDay,
  getOurMenu,
  getPayment,
  joinCustomers,
  listAnswers,
  listLetters,
  listPayments,
  lookAtHandRefund,
  refundByHand,
  refundOtherWay,
  saveAnswer,
  writeToPerson,
} from "@eightblocks/contracts";
import { NotFound, type TalkNow } from "@eightblocks/core";
import type { Entered } from "../door";
import { hasShownTheirKey } from "../door";
import type { Open } from "../open";
import { iso, isoOrNull, leftOutView, sent } from "../views";
import { signedIn } from "./account";

/** Behind our own doors there is always one of us. */
export function oneOfUs({ us }: Pick<Entered, "us">) {
  if (!us) throw new NotFound("page");
  return us;
}

/** Our own pages: the day, orders, customers and what they write (Web 10.1 to 10.4, 10.18, 10.20, 10.21, 10.26). */
export function oursDayRoutes(open: Open, app: App) {
  const { ours } = app.pages;

  open(amIOneOfUs, async (call) => {
    const me = signedIn(call);
    const staff = await app.people.ourStaff(me);
    if (!staff) return { us: null };
    const made = staff.hasPasskey ? ("asked" as const) : ("none" as const);
    const passkey = hasShownTheirKey(me, staff, app.clock.now()) ? ("shown" as const) : made;
    return { us: { name: staff.name, can: staff.can, passkey } };
  });
  open(getOurMenu, async (call) => {
    const { can, name } = oneOfUs(call);
    return { name, can, ...(await ours.menu()) };
  });
  open(getOurDay, async () => {
    const d = await ours.day();
    const { config } = app;
    const works = (isOn: boolean, helper: string) =>
      !isOn ? ("off" as const) : d.silent.includes(helper) ? ("silent" as const) : ("working" as const);
    // In development and on the stage a stand-in answers for each of them.
    const real = config.env === "production";
    return {
      now: iso(app.clock.now()),
      today: d.today,
      timeZone: d.timeZone,
      orders: d.orders,
      sold: d.sold,
      commission: d.commission,
      late: d.late,
      needs: d.needs.map((n) => ({ ...n, since: isoOrNull(n.since), until: isoOrNull(n.until) })),
      running: {
        payments: works(!d.off.includes("take_payments"), "Stripe"),
        labels: works(!real || config.easypost !== null, "EasyPost"),
        emails: { works: works(!d.off.includes("send_messages"), "Resend"), ...d.mail },
        phone: works(!real || config.twilio !== null, "Twilio"),
        mistakes: d.mistakes,
        payouts: { on: !d.off.includes("send_payouts"), ...d.payouts },
      },
    };
  });

  // ---- Orders ---------------------------------------------------------------------------------------

  const line = (p: Awaited<ReturnType<typeof ours.payments>>["payments"][number]) => ({
    number: p.number,
    name: p.name,
    shops: p.shops,
    paidCents: p.paid,
    state: p.state,
    paidAt: iso(p.paidAt),
  });
  open(listPayments, async ({ query }) => {
    const found = await ours.payments(query);
    return { ...found, payments: found.payments.map(line) };
  });
  open(getPayment, async ({ params }) => {
    const p = await ours.payment(params.number);
    return {
      ...p,
      paidAt: iso(p.paidAt),
      totalCents: p.total,
      history: p.history.map((h) => ({ ...h, at: iso(h.at) })),
      cameBack: p.cameBack.map((r) => ({ ...r, at: iso(r.at) })),
      dispute: p.dispute && { ...p.dispute, state: sent(p.dispute.state) },
      talks: p.talks.map((t) => ({ ...t, state: sent(t.state) })),
      orders: p.orders.map(({ order: o, ...x }) => ({
        number: o.number,
        shop: { slug: o.shop.slug, name: o.shop.name },
        state: sent(x.state),
        get: o.fulfillment,
        roastOn: o.roastOn,
        pickupFrom: isoOrNull(o.pickupFrom),
        arrives: o.arrives,
        timeZone: o.shop.timeZone,
        name: x.name,
        shipTo: x.shipTo,
        tracking: x.tracking,
        items: o.items.map((i) => ({
          id: i.id,
          name: i.name,
          size: i.size,
          grind: i.grind,
          quantity: i.quantity,
          cents: i.price * i.quantity,
        })),
        without: leftOutView(o),
        coffeeCents: o.coffee,
        discountCents: o.ours,
        shippingCents: o.shipping,
        taxCents: o.tax,
        paidCents: x.paid,
        commissionCents: o.commission,
        fee: {
          acquisition: o.acquisition,
          seq: o.orderSeq,
          plan: x.plan,
          bps: x.bps,
          keepCents: o.commission - o.ours,
        },
        newBagFor: x.newBagFor,
        gift: o.gift && {
          to: o.gift.to,
          email: o.gift.asked?.email ?? null,
          answeredBy: o.gift.answeredBy,
        },
        refundedCents: x.refunded,
        leftCents: x.left,
        reports: x.reports.map((r) => ({ ...r, state: sent(r.state) })),
      })),
    };
  });
  open(lookAtHandRefund, async ({ params, body }) => {
    const l = await app.lookAtHandRefund(params.number, { why: body.why, bags: body.bags ?? null });
    return {
      amountCents: l.amount,
      coffeeCents: l.coffee,
      taxCents: l.tax,
      shippingCents: l.shipping,
      payoutCents: l.fromPayout,
      commissionBackCents: l.commissionBack,
      cardFeeCents: l.cardFee,
      oursCents: l.ours,
      discountBackCents: l.discountBack,
    };
  });
  open(refundOtherWay, async (call) => {
    await app.refundOtherWay(oneOfUs(call), call.params.id, call.body.how);
    return { ok: true as const };
  });
  open(refundByHand, async (call) => {
    const { params, body } = call;
    await app.refundByHand(oneOfUs(call), params.number, {
      why: body.why,
      bags: body.bags ?? null,
      amount: body.amountCents,
      note: body.note ?? null,
    });
    return done;
  });

  // ---- Customers ------------------------------------------------------------------------------------

  open(findCustomers, ({ query }) => ours.customers(query.q));
  open(getCustomer, async ({ params }) => {
    const c = await ours.customer(params.id);
    return {
      ...c,
      signsInWith: [...c.signsInWith],
      spentCents: c.spent,
      stop: c.stop && { ...c.stop, at: iso(c.stop.at) },
      orders: c.orders.map(line),
    };
  });
  open(doForCustomer, async (call) => {
    const { id } = call.params;
    const { what, because } = call.body;
    const us = oneOfUs(call);
    const { signOut, sendData, stop, resume } = app.ourPeople;
    const DO = { sign_out: signOut, send_data: sendData, stop, resume } as const;
    await DO[what](us, id, because);
    return done;
  });
  open(changePoints, (call) =>
    app.ourPoints.give(oneOfUs(call), call.params.id, call.body.points, call.body.because),
  );
  open(deleteCustomer, async (call) => {
    await app.ourPeople.remove(oneOfUs(call), call.params.id, call.body.because);
    return done;
  });
  open(joinCustomers, async (call) => {
    await app.ourPeople.join(oneOfUs(call), call.params.id, call.body.email, call.body.because);
    return done;
  });
  open(writeToPerson, async (call) =>
    app.ourLetters.writeTo(oneOfUs(call), call.params.id, {
      body: call.body.body,
      orderNumber: call.body.number ?? null,
    }),
  );

  // ---- Messages -------------------------------------------------------------------------------------

  const letter = <T extends { readonly at: Date; readonly state: TalkNow }>(l: T) => ({
    ...l,
    at: iso(l.at),
    state: sent(l.state),
  });
  open(listLetters, async ({ query }) => {
    const found = await ours.letters(query.done === "1");
    return { ...found, now: iso(app.clock.now()), letters: found.letters.map(letter) };
  });
  open(getLetter, async ({ params }) => {
    const l = await ours.letter(params.kind, params.id);
    return {
      ...letter(l),
      lines: l.lines.map((x) => ({ ...x, at: iso(x.at) })),
      knows: l.knows.map((k) => ({ ...k, state: sent(k.state), pickupFrom: isoOrNull(k.pickupFrom) })),
    };
  });
  open(answerLetter, async (call) => {
    const { body, params } = call;
    await app.ourLetters.answer(oneOfUs(call), params.id, {
      body: body.body,
      close: body.close,
      from: body.from ?? null,
    });
    return done;
  });
  open(finishLetter, async (call) => {
    const { body, params } = call;
    await app.ourLetters.finish(oneOfUs(call), params.kind, params.id, {
      outcome: body.outcome,
      answer: body.answer ?? null,
    });
    return done;
  });
  open(listAnswers, async () => ({ answers: await ours.answers() }));
  open(saveAnswer, async (call) =>
    app.ourLetters.saveAnswer(oneOfUs(call), {
      id: call.body.id ?? null,
      about: call.body.about,
      body: call.body.body,
    }),
  );
  open(deleteAnswer, async (call) => {
    await app.ourLetters.deleteAnswer(oneOfUs(call), call.params.id);
    return done;
  });
}
