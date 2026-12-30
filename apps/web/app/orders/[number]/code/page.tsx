import * as w from "@eightblocks/words";
import type { Metadata } from "next";
import { PickupCode } from "../../../../src/orders/code";
import { backToOrder, type OrderParams, orderFor } from "../../../../src/server/order";
import { site } from "../../../../src/server/site";

export const metadata: Metadata = { title: "Pickup code", robots: { index: false } };

export default async function Page({ params }: OrderParams) {
  const { number } = await params;
  const order = await orderFor(number, "code");
  if (!order.pickup || order.gotItAt || w.staysInTheShop(order)) backToOrder(number);
  return <PickupCode order={order} site={await site()} />;
}
