import { listOrders, listRegularOrders } from "@eightblocks/contracts";
import type { Metadata } from "next";
import { SitePage } from "../../src/frames/site";
import { OrdersList } from "../../src/orders/orders-list";
import { paths } from "../../src/paths";
import { askForPage } from "../../src/server/api";
import { type Words, word } from "../../src/server/order";
import { visitor } from "../../src/server/visitor";

export const metadata: Metadata = { title: "Your orders", robots: { index: false } };

/** Every order of this account (Web 3.7, 3.8). Without one the page asks to sign in. */
export default async function OrdersPage({ searchParams }: { readonly searchParams: Words }) {
  const before = await word(searchParams, "before");
  const [{ market }, list, regular] = await Promise.all([
    visitor(),
    askForPage(listOrders, { query: before ? { before } : {} }, paths.orders),
    askForPage(listRegularOrders, {}, paths.orders),
  ]);
  return (
    <SitePage on="Orders">
      <OrdersList {...list} regular={regular} older={Boolean(before)} market={market.slug} />
    </SitePage>
  );
}
