import { getMyStop } from "@eightblocks/contracts";
import type { Metadata } from "next";
import { SitePage } from "../../../../../src/frames/site";
import { MyStopPage } from "../../../../../src/orders/stop-page";
import { paths } from "../../../../../src/paths";
import { askForPage } from "../../../../../src/server/api";
import { orderFor, type Words, word } from "../../../../../src/server/order";

export const metadata: Metadata = { title: "About your bag", robots: { index: false } };

export default async function Page({
  params,
  searchParams,
}: {
  readonly params: Promise<{ number: string; id: string }>;
  readonly searchParams: Words;
}) {
  const { number, id } = await params;
  const here = `stopped/${id}`;
  const order = await orderFor(number, here);
  const stop = await askForPage(
    getMyStop,
    { params: { number: order.number, id } },
    paths.order(number, here),
  );
  return (
    <SitePage on="Orders" back={paths.order(number)} max={620}>
      <MyStopPage order={order} stop={stop} want={await word(searchParams, "want")} />
    </SitePage>
  );
}
