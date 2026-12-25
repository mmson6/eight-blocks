import type { Metadata } from "next";
import { AgainForm } from "../../../../src/orders/again-form";
import { paths } from "../../../../src/paths";
import { backToOrder, type OrderParams, orderFor, type Words, word } from "../../../../src/server/order";

export const metadata: Metadata = { title: "Would you buy this again?", robots: { index: false } };

export default async function Page({ params, searchParams }: OrderParams & { readonly searchParams: Words }) {
  const { number } = await params;
  const order = await orderFor(number, "again");
  const wanted = (await word(searchParams, "item")) ?? order.askAbout;
  const item = order.items.find((i) => i.id === wanted);
  if (!item) return backToOrder(number);
  const answer = await word(searchParams, "answer");
  return (
    <main id="main">
      <AgainForm
        order={order}
        item={item}
        answer={answer === "yes" || answer === "no" ? answer : null}
        home={paths.home}
      />
    </main>
  );
}
