import "server-only";
import { type CoffeeSheet, getShopCoffee, listShopCoffees } from "@eightblocks/contracts";
import { notFound } from "next/navigation";
import { cache } from "react";
import { paths } from "../paths";
import { askForPage } from "./api";

export interface CoffeeParams {
  readonly params: Promise<{ slug: string; id: string }>;
}

/** Everything on the shelf of a shop. */
export const shelfOf = cache((slug: string, page = "coffees") =>
  askForPage(listShopCoffees, { params: { shop: slug } }, paths.shop(slug, page)),
);

/** One coffee, for its team. */
export const coffeeFor = cache((slug: string, id: string, page = ""): Promise<CoffeeSheet> => {
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  return askForPage(
    getShopCoffee,
    { params: { shop: slug, id } },
    paths.shop(slug, `coffees/${id}${page ? `/${page}` : ""}`),
  );
});
