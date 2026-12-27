import { getWholesalePrices } from "@eightblocks/contracts";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { ShopPage } from "../../../../../src/frames/shop";
import { paths } from "../../../../../src/paths";
import { askForPage } from "../../../../../src/server/api";
import { leads, only, type ShopParams, workFor } from "../../../../../src/server/work";
import { AddCoffee, PriceList } from "../../../../../src/wholesale/prices";
import { WholesaleTabs } from "../../../../../src/wholesale/tabs";

export const metadata: Metadata = { title: "Wholesale prices" };

/** What five pounds cost, for everybody and for some (Web 13.5). */
export default async function Page({ params }: ShopParams) {
  const { slug } = await params;
  const work = await workFor(slug, "wholesale/prices");
  only(leads(work));
  const page = await askForPage(
    getWholesalePrices,
    { params: { shop: slug } },
    paths.shop(slug, "wholesale/prices"),
  );
  if (!page.offer) redirect(paths.shop(slug, "wholesale"));
  return (
    <ShopPage
      work={work}
      on="Wholesale"
      back="wholesale"
      title="Wholesale prices"
      actions={<AddCoffee shop={slug} page={page} />}
    >
      <WholesaleTabs work={work} on="prices" />
      <PriceList shop={slug} page={page} />
    </ShopPage>
  );
}
