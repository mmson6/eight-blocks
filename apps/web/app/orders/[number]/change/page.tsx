import type { Metadata } from "next";
import { SitePage } from "../../../../src/frames/site";
import { ChangeForm } from "../../../../src/orders/change-form";
import { paths } from "../../../../src/paths";
import { backToOrder, type OrderParams, orderFor } from "../../../../src/server/order";

export const metadata: Metadata = { title: "Change your order", robots: { index: false } };

export default async function Page({ params }: OrderParams) {
  const { number } = await params;
  const order = await orderFor(number, "change");
  if (!order.allowed.includes("change")) backToOrder(number);
  return (
    <SitePage on="Orders" back={paths.order(number)} max={620}>
      <ChangeForm order={order} />
    </SitePage>
  );
}
