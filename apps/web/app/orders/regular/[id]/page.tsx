import { getRegularOrder, listCards, paymentSettings } from "@eightblocks/contracts";
import * as w from "@eightblocks/words";
import type { Metadata } from "next";
import { SitePage } from "../../../../src/frames/site";
import { paths } from "../../../../src/paths";
import { type LookAt, RegularOrder } from "../../../../src/regular/regular-order";
import { ask, askForPage, askOrNot } from "../../../../src/server/api";
import { type Words, word } from "../../../../src/server/order";

export const metadata: Metadata = { title: "Your regular order", robots: { index: false } };

const LOOKS: readonly LookAt[] = ["skip", "card", "pause", "stop"];

/** One regular order (Web 12.7). An email may point at one thing on it. Nothing happens before they press here. */
export default async function RegularOrderPage({
  params,
  searchParams,
}: {
  readonly params: Promise<{ id: string }>;
  readonly searchParams: Words;
}) {
  const { id } = await params;
  const look = await word(searchParams, "look");
  const order = await askForPage(getRegularOrder, { params: { id } }, paths.regular(id, "", { look }));
  const [kept, payment] = await Promise.all([askOrNot(listCards, {}), ask(paymentSettings, {})]);
  return (
    <SitePage on="Orders" back={paths.orders} max={620}>
      <RegularOrder
        order={order}
        title={w.regularState({ everyWeeks: order.everyWeeks, status: order.state })}
        cards={kept?.cards ?? []}
        payment={payment}
        look={LOOKS.find((l) => l === look) ?? null}
      />
    </SitePage>
  );
}
