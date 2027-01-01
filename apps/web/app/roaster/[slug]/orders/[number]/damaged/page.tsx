import { ButtonLink, P, Row, Stack } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { ShopPage } from "../../../../../../src/frames/shop";
import { paths } from "../../../../../../src/paths";
import { type ShopOrderParams, shopOrderFor } from "../../../../../../src/server/shop-order";
import { workFor } from "../../../../../../src/server/work";
import { BagsAreDamaged } from "../../../../../../src/work/buttons";

export const metadata: Metadata = { title: "The bags are damaged" };

/** A box came back, and what is in it cannot be sold or sent again (Web 7.20). */
export default async function Page({ params }: ShopOrderParams) {
  const { slug, number } = await params;
  const [work, order] = await Promise.all([
    workFor(slug, `orders/${number}/damaged`),
    shopOrderFor(slug, number, "damaged"),
  ]);
  const back = `orders/${order.number}`;
  if (order.box?.status !== "returned" || !["roasted", "ready"].includes(order.status)) {
    redirect(paths.shop(slug, back));
  }
  const first = w.decides(order);
  // The mail could not find the door, and nobody has named another one: new bags would come back, too.
  const mayBeMoney = order.asks?.kind === "returned" && order.asks.chosen === null;
  return (
    <ShopPage work={work} on="Orders" back={back} title="The bags are damaged?" sub={order.number}>
      <Stack gap={24} className="narrow-tool">
        <P>
          Then {first} gets new ones from your next roast. We buy them from you at your full price, pay the
          label, and ask USPS for the money. Your payout for the first bags stays. You can throw these away.
        </P>
        {mayBeMoney ? (
          <P>
            {first} has not told us yet where they go. If the address was wrong, {first} gets the money back
            instead. That costs you nothing, either.
          </P>
        ) : null}
        <Row gap={12} wrap>
          <BagsAreDamaged shop={slug} number={order.number} sendsNew={!mayBeMoney} />
          <ButtonLink look="second" full="phone" to={paths.shop(slug, back)}>
            No, they are fine
          </ButtonLink>
        </Row>
      </Stack>
    </ShopPage>
  );
}
