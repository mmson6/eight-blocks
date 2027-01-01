import { isInTheShop } from "@eightblocks/core/live";
import { ButtonLink, Icon } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import type { Metadata } from "next";
import { ShopPage } from "../../../../../src/frames/shop";
import { paths } from "../../../../../src/paths";
import { type Words, word } from "../../../../../src/server/order";
import { type ShopOrderParams, shopOrderFor } from "../../../../../src/server/shop-order";
import { workFor } from "../../../../../src/server/work";
import { orderSub, ShopOrderPage, waitsForAddress } from "../../../../../src/work/order";

export const metadata: Metadata = { title: "An order" };

/** One order (Web 7.8). The code on a customer's screen opens it with `?code=…`, ready to hand over. */
export default async function Page({
  params,
  searchParams,
}: ShopOrderParams & { readonly searchParams: Words }) {
  const { slug, number } = await params;
  const code = await word(searchParams, "code");
  const page = `orders/${number}${code ? `?code=${encodeURIComponent(code)}` : ""}`;
  const [work, order] = await Promise.all([workFor(slug, page), shopOrderFor(slug, number)]);
  const needsSticker = isInTheShop(order.state) && !waitsForAddress(order);
  return (
    <ShopPage
      work={work}
      on="Orders"
      back="orders"
      title={w.shortName(order.name)}
      sub={orderSub(order)}
      actions={
        needsSticker ? (
          <ButtonLink look="second" small to={paths.shop(slug, "stickers", { order: order.number })}>
            <Icon name="print" size={18} />
            Print the sticker
          </ButtonLink>
        ) : null
      }
    >
      <ShopOrderPage
        work={work}
        order={order}
        code={code && order.can.includes("hand_over") ? code.toUpperCase().slice(0, 8) : undefined}
      />
    </ShopPage>
  );
}
