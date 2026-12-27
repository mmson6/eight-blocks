import { ApiError, getTalk } from "@eightblocks/contracts";
import type { Metadata } from "next";
import { SitePage } from "../../../../src/frames/site";
import { OrderTalk } from "../../../../src/orders/talk";
import { paths } from "../../../../src/paths";
import { ask } from "../../../../src/server/api";
import { type OrderParams, orderFor } from "../../../../src/server/order";

export const metadata: Metadata = { title: "Talking with us", robots: { index: false } };

export default async function Page({ params }: OrderParams) {
  const { number } = await params;
  const order = await orderFor(number, "talk");
  const talk = order.talkId
    ? await ask(getTalk, { params: { number: order.number } }).catch((error) => {
        if (error instanceof ApiError && error.code === "not_found") return null;
        throw error;
      })
    : null;
  return (
    <SitePage on="Orders" back={paths.order(number)} max={620}>
      <OrderTalk order={order} first={talk} />
    </SitePage>
  );
}
