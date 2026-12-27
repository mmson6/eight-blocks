import { getGiftCards } from "@eightblocks/contracts";
import { P } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import type { Metadata } from "next";
import { ShopPage } from "../../../../src/frames/shop";
import { paths } from "../../../../src/paths";
import { askForPage } from "../../../../src/server/api";
import { type Words, word } from "../../../../src/server/order";
import { type ShopParams, workFor } from "../../../../src/server/work";
import { GiftCards } from "../../../../src/work/gift-cards";

export const metadata: Metadata = { title: "Cards for gifts" };

/** The cards that go into the boxes of gifts (Web 12.9): of one order, or of all that have not left yet. */
export default async function Page({ params, searchParams }: ShopParams & { readonly searchParams: Words }) {
  const { slug } = await params;
  const order = await word(searchParams, "order");
  const [work, all] = await Promise.all([
    workFor(slug, "cards"),
    askForPage(
      getGiftCards,
      { params: { shop: slug }, query: { order } },
      paths.shop(slug, "cards", { order }),
    ),
  ]);
  const count = all.cards.length;
  return (
    <ShopPage
      work={work}
      on="Orders"
      back={order ? `orders/${order}` : "labels"}
      title={
        count === 0
          ? "No card to print"
          : count === 1
            ? "The card for the box"
            : `${w.count(count, "card")} for gifts`
      }
      sub={order ? `Order ${order.toUpperCase()}` : undefined}
    >
      {count === 0 ? (
        <P>
          {order
            ? "This order is no gift, or nobody has said yet where it goes."
            : "No gift waits for its box right now."}
        </P>
      ) : (
        <GiftCards all={all} />
      )}
    </ShopPage>
  );
}
