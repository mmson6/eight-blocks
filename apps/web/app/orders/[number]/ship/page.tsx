import { paymentSettings } from "@hereabouts/contracts";
import type { Metadata } from "next";
import { SitePage } from "../../../../src/frames/site";
import { ShipForm } from "../../../../src/orders/ship-form";
import { ask } from "../../../../src/server/api";
import { backToOrder, type OrderParams, orderFor } from "../../../../src/server/order";

export const metadata: Metadata = { title: "Where should we send it?", robots: { index: false } };

/** The postage paid later (Web 3.39), or nothing to pay when it was not the customer's mistake (3.21). */
export default async function Page({ params }: OrderParams) {
  const { number } = await params;
  const [order, payment] = await Promise.all([orderFor(number, "ship"), ask(paymentSettings, {})]);
  if (!order.shipInstead && !order.choice?.options.includes("ship")) backToOrder(number);
  return (
    <SitePage on="Orders" max={620}>
      <ShipForm order={order} payment={payment} saved={[]} />
    </SitePage>
  );
}
