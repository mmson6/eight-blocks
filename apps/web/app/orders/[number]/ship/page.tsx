import { listAddresses, openCardFields, paymentSettings } from "@eightblocks/contracts";
import type { Metadata } from "next";
import { SitePage } from "../../../../src/frames/site";
import { ShipForm } from "../../../../src/orders/ship-form";
import { paths } from "../../../../src/paths";
import { ask } from "../../../../src/server/api";
import { backToOrder, type OrderParams, orderFor } from "../../../../src/server/order";
import { visitor } from "../../../../src/server/visitor";

export const metadata: Metadata = { title: "Where should we send it?", robots: { index: false } };

/** The postage paid later (Web 3.39), or nothing to pay when it was not the customer's mistake (3.21). */
export default async function Page({ params }: OrderParams) {
  const { number } = await params;
  const [order, payment, { me }] = await Promise.all([
    orderFor(number, "ship"),
    ask(paymentSettings, {}),
    visitor(),
  ]);
  if (!order.shipInstead && !order.choice?.options.includes("ship")) backToOrder(number);
  const [saved, cards] = me
    ? await Promise.all([ask(listAddresses, {}), ask(openCardFields, { query: {} })])
    : [{ addresses: [] }, { browserSecret: null }];
  return (
    <SitePage on="Orders" back={paths.order(number)} max={620}>
      <ShipForm order={order} payment={payment} saved={saved.addresses} keptCards={cards.browserSecret} />
    </SitePage>
  );
}
