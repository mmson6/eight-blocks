import { type OrderForMail, ordersForMail, shopPeople } from "@hereabouts/adapters";
import { type OrderInMail, receipt, shopNewOrder, shortShop } from "@hereabouts/emails";
import * as w from "@hereabouts/words";
import type { MailContext, WriteMail } from "./mail-room";

/** The link in a receipt opens the order without signing in. It counts as "this email is mine". */
const LINK_DAYS = 180;

export async function orderLink(
  { trx, secrets, config, now }: MailContext,
  checkoutId: string,
): Promise<string> {
  const token = secrets.token();
  await trx
    .insertInto("order_access_token")
    .values({
      checkout_id: checkoutId,
      token_hash: secrets.fingerprint(token),
      expires_at: new Date(now.getTime() + LINK_DAYS * 86_400_000),
    })
    .execute();
  return `${config.webUrl}/receipt/${token}`;
}

export function inMail(o: OrderForMail, { photo, config }: MailContext): OrderInMail {
  return {
    number: o.number,
    shop: o.shop,
    timeZone: o.timeZone,
    today: o.today,
    get: o.get,
    bags: o.bags.map((b) => ({ ...b, photo: photo(b.photoKey) })),
    roastOn: o.roastOn,
    roastedOn: o.roastedOn,
    pickupFrom: o.pickupFrom?.toISOString() ?? null,
    address: o.street,
    neighborhood: o.neighborhood,
    hours: o.hours,
    arrives: o.arrives,
    changeUntil: o.changeUntil?.toISOString() ?? null,
    holdUntil: o.holdUntil,
    name: o.name,
    code: o.code,
    url: `${config.webUrl}/orders/${o.number}`,
  };
}

/** Coffee, our discount for each shop, shipping, tax, and what was paid. */
export function moneyOf(orders: readonly OrderForMail[], paidWith: string | null) {
  const sum = (pick: (o: OrderForMail) => number) => orders.reduce((n, o) => n + pick(o), 0);
  const boxes = orders.filter((o) => o.get === "shipping");
  return [
    { label: "Coffee", amount: w.usd(sum((o) => o.money.coffee)) },
    ...orders
      .filter((o) => o.money.discount > 0)
      .map((o) => ({
        label: `First order at ${o.shop}`,
        amount: w.usd(-o.money.discount),
        kind: "ours" as const,
      })),
    ...(boxes.length > 0
      ? [
          {
            label: boxes.length === 1 ? `Shipping from ${shortShop(boxes[0]?.shop ?? "")}` : "Shipping",
            amount: w.usd(sum((o) => o.money.shipping)),
          },
        ]
      : []),
    { label: "Sales tax", amount: w.usd(sum((o) => o.money.tax)) },
    {
      label: paidWith ? `Paid with ${paidWith}` : "Paid",
      amount: w.usd(sum((o) => o.money.total)),
      kind: "total" as const,
    },
  ];
}

const receiptMail: WriteMail = async (context, about) => {
  const checkoutId = about.checkoutId ?? "";
  const orders = await ordersForMail(context.trx, context.now, { checkoutId });
  const first = orders[0];
  if (!first?.email) return [];
  const card = await context.trx
    .selectFrom("checkout")
    .select(["card_brand", "card_last4"])
    .where("id", "=", checkoutId)
    .executeTakeFirst();
  const isGuest = first.userId === null;
  const url = isGuest
    ? await orderLink(context, checkoutId)
    : `${context.config.webUrl}/orders${orders.length === 1 ? `/${first.number}` : ""}`;
  return [
    {
      to: first.email,
      key: `receipt:${checkoutId}:${about.round ?? "1"}`,
      orderId: first.id,
      atOnce: true,
      timeZone: first.timeZone,
      mail: receipt({
        number: first.number.replace(/-[A-Z]$/, ""),
        firstName: w.firstName(first.name),
        orders: orders.map((o) => inMail(o, context)),
        money: moneyOf(
          orders,
          card?.card_last4 ? `${w.sentence(card.card_brand ?? "card")} ending ${card.card_last4}` : null,
        ),
        url,
        notMeUrl: isGuest ? `${url}/not-me` : null,
      }),
    },
  ];
};

const shopNewOrderMail: WriteMail = async (context, about) => {
  const [order] = await ordersForMail(context.trx, context.now, { orderId: about.orderId ?? "" });
  if (!order || order.status === "cancelled") return [];
  const people = await shopPeople(context.trx, order.shopId, "new_order_each", ["owner"]);
  const { webUrl } = context.config;
  return people.map((person) => ({
    to: person.email,
    key: `shop_new_order:${order.id}`,
    orderId: order.id,
    timeZone: order.timeZone,
    mail: shopNewOrder(inMail(order, context), {
      receivesCents: order.money.shopGets,
      todayUrl: `${webUrl}/roaster/${order.shopSlug}`,
      settingsUrl: `${webUrl}/roaster/${order.shopSlug}/team`,
    }),
  }));
};

export const orderMails = {
  receipt: receiptMail,
  shop_new_order: shopNewOrderMail,
} satisfies Record<string, WriteMail>;
