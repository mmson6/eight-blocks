import type { OrderForMail } from "@hereabouts/adapters";
import { giftOpenUntil, giftWord } from "@hereabouts/core";
import * as mails from "@hereabouts/emails";
import * as w from "@hereabouts/words";
import type { MailContext, WriteMail } from "./mail-room";
import { cardName, inMail, oneOrder, pointsBack, toCustomer } from "./order-mails";

// Coffee for somebody else (Web 12.9, 12.12, 5.53).

/** The page of the friend. The link is signed and names no person. Another letter ends it. */
const friendUrl = ({ secrets, config }: MailContext, order: OrderForMail): string =>
  `${config.webUrl}/gift/${secrets.sign(giftWord(order.id, order.gift?.asked?.letter ?? 0))}`;

const giftAsk: WriteMail = async (context, about) => {
  const order = await oneOrder(context, about.orderId);
  const asked = order?.gift?.asked;
  // Somebody has said it in the meantime, or a newer letter is on its way.
  if (!order?.gift?.waits || !asked || String(asked.letter) !== about.letter || order.status !== "placed")
    return [];
  return [
    {
      to: asked.email,
      key: `gift_ask:${order.id}:${asked.letter}`,
      orderId: order.id,
      timeZone: order.timeZone,
      // They pressed "Pay" or "Send it again" in this minute.
      ...(asked.again ? {} : { atOnce: true as const }),
      mail: mails.giftAsk(inMail(order, context), {
        from: w.firstName(order.gift.from) || "A friend",
        to: w.firstName(order.gift.to),
        url: friendUrl(context, order),
        answerBy: giftOpenUntil(order, asked.giveUpAt).toISOString(),
        again: asked.again,
      }),
    },
  ];
};

/** Beside the one to the giver. A gift whose address the giver typed may be a surprise, so nobody hears it before. */
const giftShipped: WriteMail = async (context, about) => {
  const order = await oneOrder(context, about.orderId);
  if (order?.gift?.answeredBy !== "friend" || !order.gift.asked) return [];
  return [
    {
      to: order.gift.asked.email,
      key: `gift_shipped:${order.id}:${about.boxId}`,
      orderId: order.id,
      timeZone: order.timeZone,
      mail: mails.giftShipped(inMail(order, context), {
        from: w.firstName(order.gift.from) || "a friend",
        url: friendUrl(context, order),
      }),
    },
  ];
};

const giftOver = toCustomer(
  (_, o) => `gift_over:${o.id}`,
  (context) => async (o, raw) => {
    const { back } = await context.trx
      .selectFrom("refund")
      .select((e) => e.fn.coalesce(e.fn.sum<number>("amount_cents"), e.val(0)).as("back"))
      .where("order_id", "=", raw.id)
      .where("status", "!=", "failed")
      .executeTakeFirstOrThrow();
    const points = await pointsBack(context, raw.id);
    return mails.giftOver(o, {
      to: w.firstName(raw.gift?.to ?? "") || "Your friend",
      amountCents: Number(back),
      card: cardName(raw),
      points: points.reduce((n, p) => n + p.points, 0),
    });
  },
);

const giftUnreachable = toCustomer(
  (_, o) => `gift_unreachable:${o.id}:${o.gift?.asked?.letter ?? 0}`,
  () => (o, raw) =>
    raw.gift?.waits && raw.gift.asked?.bounced && raw.status === "placed"
      ? mails.giftUnreachable(o, {
          to: w.firstName(raw.gift.to) || "Your friend",
          email: raw.gift.asked.email,
        })
      : null,
);

export const giftMails = {
  gift_ask: giftAsk,
  gift_shipped: giftShipped,
  gift_over: giftOver,
  gift_unreachable: giftUnreachable,
} satisfies Record<string, WriteMail>;
