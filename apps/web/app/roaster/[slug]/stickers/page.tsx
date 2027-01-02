import { getStickers } from "@eightblocks/contracts";
import { P } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import type { Metadata } from "next";
import { ShopPage } from "../../../../src/frames/shop";
import { paths } from "../../../../src/paths";
import { askForPage } from "../../../../src/server/api";
import { type Words, word } from "../../../../src/server/order";
import { type ShopParams, workFor } from "../../../../src/server/work";
import { Stickers } from "../../../../src/work/stickers";

export const metadata: Metadata = { title: "Stickers for the bags" };

/** One sticker for each bag (Web 7.21): of a roast, of one order, or of today. */
export default async function Page({ params, searchParams }: ShopParams & { readonly searchParams: Words }) {
  const { slug } = await params;
  const [roast, order] = await Promise.all([word(searchParams, "roast"), word(searchParams, "order")]);
  const here = paths.shop(slug, "stickers", { roast, order });
  const [work, bags] = await Promise.all([
    workFor(slug, "stickers"),
    askForPage(getStickers, { params: { shop: slug }, query: { roast, order } }, here),
  ]);
  const count = bags.stickers.length;
  return (
    <ShopPage
      work={work}
      on={order ? "Orders" : "Roast plan"}
      back={order ? `orders/${order}` : bags.on ? `roasts/${bags.on}` : "roasts"}
      title={
        count === 0
          ? "No stickers to print"
          : order
            ? w.count(count, "sticker")
            : `${w.count(count, "sticker")} for ${bags.on === work.today || !bags.on ? "today" : w.day(bags.on, work.today)}`
      }
      sub={
        order
          ? `Order ${order.toUpperCase()}`
          : bags.on
            ? `Roast of ${w.day(bags.on, work.today)}`
            : undefined
      }
    >
      {count === 0 ? (
        <P>No bag of an order from here is in this roast.</P>
      ) : (
        <Stickers slug={slug} bags={bags} />
      )}
    </ShopPage>
  );
}
