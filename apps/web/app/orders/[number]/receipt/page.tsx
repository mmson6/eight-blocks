import { getCheckout } from "@eightblocks/contracts";
import type { Metadata } from "next";
import { SitePage } from "../../../../src/frames/site";
import { Receipt } from "../../../../src/orders/receipt";
import { paths } from "../../../../src/paths";
import { askForPage } from "../../../../src/server/api";
import { type OrderParams, orderFor } from "../../../../src/server/order";

export const metadata: Metadata = { title: "Receipt", robots: { index: false } };

export default async function Page({ params }: OrderParams) {
  const { number } = await params;
  const order = await orderFor(number, "receipt");
  const checkout = await askForPage(
    getCheckout,
    { params: { id: order.payment.checkoutId } },
    paths.order(number, "receipt"),
  );
  return (
    <SitePage on="Orders" back={paths.order(number)}>
      <Receipt order={order} checkout={checkout} />
    </SitePage>
  );
}
