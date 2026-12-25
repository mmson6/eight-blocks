import type { Metadata } from "next";
import { SitePage } from "../../../../src/frames/site";
import { ProblemList } from "../../../../src/orders/problem-list";
import { paths } from "../../../../src/paths";
import { backToOrder, type OrderParams, orderFor, type Words, word } from "../../../../src/server/order";

export const metadata: Metadata = { title: "What went wrong?", robots: { index: false } };

export default async function Page({ params, searchParams }: OrderParams & { readonly searchParams: Words }) {
  const { number } = await params;
  const order = await orderFor(number, "problem");
  if (order.isTest) backToOrder(number);
  const item = (await word(searchParams, "item")) ?? null;
  return (
    <SitePage on="Orders" back={paths.order(number)} max={1000}>
      <ProblemList order={order} item={order.items.some((i) => i.id === item) ? item : null} />
    </SitePage>
  );
}
