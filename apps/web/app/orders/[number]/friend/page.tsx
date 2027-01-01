import { canBeFetched } from "@eightblocks/core/live";
import type { Metadata } from "next";
import { SitePage } from "../../../../src/frames/site";
import { FriendForm } from "../../../../src/orders/friend";
import { nameOf, Top } from "../../../../src/orders/top";
import { paths } from "../../../../src/paths";
import { backToOrder, type OrderParams, orderFor } from "../../../../src/server/order";

export const metadata: Metadata = { title: "A friend picks it up", robots: { index: false } };

export default async function Page({ params }: OrderParams) {
  const { number } = await params;
  const order = await orderFor(number, "friend");
  if (order.get !== "pickup" || order.isTest || !canBeFetched(order.state)) backToOrder(number);
  return (
    <SitePage on="Orders" max={620} back={paths.order(order.number)}>
      <div className="stack" style={{ gap: 28 }}>
        <Top small={nameOf(order)} title="Who picks it up?">
          They get a page with your name, the code, the address and the hours. Nothing about your payment
          stands on it.
        </Top>
        <FriendForm order={order} />
      </div>
    </SitePage>
  );
}
