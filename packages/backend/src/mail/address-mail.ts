import { isInTheShop } from "@eightblocks/core";
import * as mails from "@eightblocks/emails";
import * as w from "@eightblocks/words";
import { friendUrl } from "./gift-mails";
import type { WriteMail } from "./mail-room";
import { inMail, linkTo, oneOrder } from "./order-mails";

/** The street that a friend typed goes to the box and to the friend, and to nobody else. */
export const addressQuestion: WriteMail = async (context, about) => {
  const order = await oneOrder(context, about.orderId);
  if (!order?.shipTo) return [];
  const { shipTo, gift } = order;
  const friend = gift?.answeredBy === "friend" ? gift.asked : null;
  const to = friend?.email ?? order.email;
  if (!to) return [];
  const mayChange = isInTheShop(order.state) && order.changeUntil !== null && order.changeUntil > context.now;
  // After orders have closed a friend has no page to change it, and no order to write to us about. The giver has.
  const friendsUrl = mayChange ? friendUrl(context, order) : null;
  const url = friend ? friendsUrl : await linkTo(context, order, mayChange ? "/change" : "/talk");
  return [
    {
      to,
      key: `address_question:${order.id}:${about.at}`,
      orderId: order.id,
      timeZone: order.timeZone,
      mail: mails.addressQuestion(inMail(order, context), {
        says: about.says ?? "",
        address: `${[shipTo.street, shipTo.unit].filter(Boolean).join(", ")}, ${shipTo.city}, ${shipTo.region} ${shipTo.postalCode}`,
        url,
        changeUntil: mayChange ? (order.changeUntil?.toISOString() ?? null) : null,
        giftFrom: friend ? w.firstName(gift?.from ?? "") || "A friend" : null,
      }),
    },
  ];
};
