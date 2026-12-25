import type { Metadata } from "next";
import { SitePage } from "../../../src/frames/site";
import { OrderPage } from "../../../src/orders/order-page";
import { type OrderParams, orderFor, type Words, word } from "../../../src/server/order";

export const metadata: Metadata = { title: "Your order", robots: { index: false } };

export default async function Page({ params, searchParams }: OrderParams & { readonly searchParams: Words }) {
  const { number } = await params;
  const order = await orderFor(number);
  return (
    <SitePage on="Orders">
      <OrderPage
        order={order}
        answer={await word(searchParams, "answer")}
        cancel={(await word(searchParams, "cancel")) !== undefined}
      />
    </SitePage>
  );
}
