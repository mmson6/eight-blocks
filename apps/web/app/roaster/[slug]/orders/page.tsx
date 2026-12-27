import { listShopOrders, OrdersShown } from "@eightblocks/contracts";
import type { Metadata } from "next";
import { ShopPage } from "../../../../src/frames/shop";
import { paths } from "../../../../src/paths";
import { askForPage } from "../../../../src/server/api";
import { type Words, word } from "../../../../src/server/order";
import { type ShopParams, workFor } from "../../../../src/server/work";
import { OrdersPage } from "../../../../src/work/orders";

export const metadata: Metadata = { title: "Orders" };

export default async function Page({ params, searchParams }: ShopParams & { readonly searchParams: Words }) {
  const { slug } = await params;
  const [wish, q] = await Promise.all([word(searchParams, "show"), word(searchParams, "q")]);
  const show = OrdersShown.safeParse(wish).data ?? "open";
  const words = q?.trim().slice(0, 80) ?? "";
  const [work, page] = await Promise.all([
    workFor(slug, "orders"),
    askForPage(
      listShopOrders,
      { params: { shop: slug }, query: { show, ...(words ? { q: words } : {}) } },
      paths.shop(slug, "orders", { show: wish, q }),
    ),
  ]);
  return (
    <ShopPage work={work} on="Orders" title="Orders">
      <OrdersPage
        shop={slug}
        today={work.today}
        show={show}
        q={words}
        counts={page.counts}
        first={page.orders}
        next={page.next}
      />
    </ShopPage>
  );
}
