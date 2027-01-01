import { canBeFetched } from "@eightblocks/core/live";
import type { Metadata } from "next";
import { PickupCode } from "../../../../src/orders/code";
import { backToOrder, type OrderParams, orderFor } from "../../../../src/server/order";
import { site } from "../../../../src/server/site";

export const metadata: Metadata = { title: "Pickup code", robots: { index: false } };

export default async function Page({ params }: OrderParams) {
  const { number } = await params;
  const order = await orderFor(number, "code");
  if (!order.pickup || !canBeFetched(order.state)) backToOrder(number);
  return <PickupCode order={order} site={await site()} />;
}
