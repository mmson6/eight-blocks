import "server-only";
import { getShopOrder, type ShopOrder } from "@eightblocks/contracts";
import { cache } from "react";
import { paths } from "../paths";
import { askForPage } from "./api";

export interface ShopOrderParams {
  readonly params: Promise<{ slug: string; number: string }>;
}

/** An order of an address, as the shop sees it. */
export const shopOrderFor = cache(
  (slug: string, number: string, page = ""): Promise<ShopOrder> =>
    askForPage(
      getShopOrder,
      { params: { shop: slug, number: number.toUpperCase() } },
      paths.shop(slug, `orders/${number}${page ? `/${page}` : ""}`),
    ),
);
