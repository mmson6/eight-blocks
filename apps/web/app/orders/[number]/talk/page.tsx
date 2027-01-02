import { ApiError, getTalk } from "@eightblocks/contracts";
import type { Metadata } from "next";
import { SitePage } from "../../../../src/frames/site";
import { OrderTalk } from "../../../../src/orders/talk";
import { paths } from "../../../../src/paths";
import { ask } from "../../../../src/server/api";
import { backToOrder, type OrderParams, orderFor, type Words, word } from "../../../../src/server/order";

export const metadata: Metadata = { title: "Talking with us", robots: { index: false } };

export default async function Page({ params, searchParams }: OrderParams & { readonly searchParams: Words }) {
  const { number } = await params;
  const who = (await word(searchParams, "with")) === "shop" ? "shop" : "us";
  const order = await orderFor(number, who === "shop" ? "talk?with=shop" : "talk");
  if (who === "shop" && !order.talks.includes("shop")) return backToOrder(order.number);
  const talk = order.talks.includes(who)
    ? await ask(getTalk, { params: { number: order.number }, query: { with: who } }).catch((error) => {
        if (error instanceof ApiError && error.code === "not_found") return null;
        throw error;
      })
    : null;
  return (
    <SitePage on="Orders" back={paths.order(number)} max={620}>
      <OrderTalk order={order} who={who} first={talk} />
    </SitePage>
  );
}
