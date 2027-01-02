import { lookAtHere } from "@eightblocks/contracts";
import { canBeFetched } from "@eightblocks/core/live";
import type { Metadata } from "next";
import { OrderCounter } from "../../../../src/orders/counter";
import { paths } from "../../../../src/paths";
import { askForPage } from "../../../../src/server/api";
import { backToOrder, type OrderParams, orderFor } from "../../../../src/server/order";

export const metadata: Metadata = { title: "At the counter", robots: { index: false } };

/** What somebody holds up at the counter (App C.3 to C.6, C.11 to C.13). */
export default async function Page({ params }: OrderParams) {
  const { number } = await params;
  const order = await orderFor(number, "counter");
  if (order.get !== "pickup" || !order.pickup || order.friend || !canBeFetched(order.state))
    backToOrder(number);
  const here = await askForPage(
    lookAtHere,
    { params: { number: order.number } },
    paths.order(order.number, "counter"),
  );
  const others = await Promise.all(here.together.filter((n) => n !== order.number).map((n) => orderFor(n)));
  return <OrderCounter order={order} others={others} first={here} />;
}
