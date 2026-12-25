import type { Metadata } from "next";
import { SitePage } from "../../../src/frames/site";
import { OrderPage } from "../../../src/orders/order-page";
import { paths } from "../../../src/paths";
import { type OrderParams, orderFor, type Words, word } from "../../../src/server/order";
import { visitor } from "../../../src/server/visitor";

export const metadata: Metadata = { title: "Your order", robots: { index: false } };

export default async function Page({ params, searchParams }: OrderParams & { readonly searchParams: Words }) {
  const { number } = await params;
  const [order, { me }] = await Promise.all([orderFor(number), visitor()]);
  return (
    <SitePage on="Orders" {...(me ? { back: paths.orders } : {})}>
      <OrderPage
        order={order}
        answer={await word(searchParams, "answer")}
        cancel={(await word(searchParams, "cancel")) !== undefined}
      />
    </SitePage>
  );
}
