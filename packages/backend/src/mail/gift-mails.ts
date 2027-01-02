import type { OrderForMail } from "@eightblocks/adapters";
import { paths } from "@eightblocks/contracts/paths";
import { giftOpenUntil, giftWord, placeOf } from "@eightblocks/core";
import * as mails from "@eightblocks/emails";
import * as w from "@eightblocks/words";
import type { MailContext, WriteMail } from "./mail-room";
import { cardName, inMail, namedDay, oneOrder, toCustomer, wentBack } from "./order-mails";

// Coffee for somebody else (Web 12.9, 12.12, 5.53).

/** The page of the friend. The link is signed and names no person. Another letter ends it. */
export const friendUrl = ({ secrets, config }: MailContext, order: OrderForMail): string =>
  `${config.webUrl}${paths.giftFor(secrets.sign(giftWord(order.id, order.gift?.asked?.letter ?? 0)))}`;

const waitsForAddress = ({ state }: OrderForMail): boolean => placeOf(state).is === "waits_for_address";

const giftAsk: WriteMail = async (context, about) => {
  const order = await oneOrder(context, about.orderId);
  const asked = order?.gift?.asked;
  // Somebody has said it in the meantime, or a newer letter is on its way.
  if (!order?.gift || !asked || String(asked.letter) !== about.letter || !waitsForAddress(order)) return [];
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
  // It waited for the morning, and in the night the mail has turned the box around. Then only the giver hears of it, and chooses.
  if (["goes_back", "came_back"].includes(placeOf(order.state).is)) return [];
  return [
    {
      to: order.gift.asked.email,
      key: `gift_shipped:${order.id}:${about.boxId}`,
      orderId: order.id,
      timeZone: order.timeZone,
      mail: mails.giftShipped(inMail(order, context), {
        from: w.firstName(order.gift.from) || "a friend",
        url: friendUrl(context, order),
        isNewBag: order.isNewBag,
        on: namedDay(order),
      }),
    },
  ];
};

const giftOver = toCustomer(
  (_, o) => `gift_over:${o.id}`,
  (context) => async (o, raw) => {
    const back = await wentBack(context, raw.id);
    return mails.giftOver(o, {
      to: w.firstName(raw.gift?.to ?? "") || "Your friend",
      amountCents: back.cents,
      card: cardName(raw),
      points: back.points,
    });
  },
);

const giftUnreachable = toCustomer(
  (_, o) => `gift_unreachable:${o.id}:${o.gift?.asked?.letter ?? 0}`,
  () => (o, raw) =>
    raw.gift?.asked?.bounced && waitsForAddress(raw)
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
