import { getWholesaleOrder } from "@eightblocks/contracts";
import type { Metadata } from "next";
import { ShopPage } from "../../../../../../src/frames/shop";
import { paths } from "../../../../../../src/paths";
import { askForPage } from "../../../../../../src/server/api";
import { leads, workFor } from "../../../../../../src/server/work";
import { ShopOrderPage } from "../../../../../../src/wholesale/one-order";

interface Props {
  readonly params: Promise<{ slug: string; number: string }>;
}
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return { title: `Order ${(await params).number}` };
}

/** One order of a business: a question to answer, bags to pack, or a delivery that went out. */
export default async function Page({ params }: Props) {
  const { slug, number } = await params;
  const here = `wholesale/orders/${number}`;
  const work = await workFor(slug, here);
  const order = await askForPage(
    getWholesaleOrder,
    { params: { shop: slug, number } },
    paths.shop(slug, here),
  );
  return (
    <ShopPage
      work={work}
      on="Wholesale"
      back={leads(work) && order.status === "asked" ? "wholesale" : "wholesale/week"}
      title={order.company.name}
      sub={`Order ${order.number}`}
    >
      <ShopOrderPage work={work} order={order} />
    </ShopPage>
  );
}
