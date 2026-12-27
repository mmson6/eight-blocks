import { getBusinessOrder } from "@eightblocks/contracts";
import type { Metadata } from "next";
import { OrderOfBusiness } from "../../../../../src/business/one-order";
import { BusinessPage } from "../../../../../src/frames/business";
import { paths } from "../../../../../src/paths";
import { askForPage } from "../../../../../src/server/api";
import { companyFor } from "../../../../../src/server/business";

interface Props {
  readonly params: Promise<{ company: string; number: string }>;
}
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return { title: `Order ${(await params).number}` };
}

/** One order: one roaster, one roast. */
export default async function Page({ params }: Props) {
  const { company: slug, number } = await params;
  const here = `orders/${number}`;
  const company = await companyFor(slug, here);
  const order = await askForPage(
    getBusinessOrder,
    { params: { company: slug, number } },
    paths.business(slug, here),
  );
  return (
    <BusinessPage
      company={company}
      on={order.kind === "regular" ? "Regular orders" : order.kind === "event" ? "Event order" : "Order"}
      back={order.kind === "regular" ? "regular" : "order"}
      title={`Order ${order.number}`}
      sub={order.shop.name}
    >
      <OrderOfBusiness company={slug} order={order} />
    </BusinessPage>
  );
}
