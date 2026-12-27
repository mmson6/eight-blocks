import { listBusinessAccounts } from "@eightblocks/contracts";
import type { Metadata } from "next";
import { ShopPage } from "../../../../../src/frames/shop";
import { paths } from "../../../../../src/paths";
import { askForPage } from "../../../../../src/server/api";
import { leads, only, type ShopParams, workFor } from "../../../../../src/server/work";
import { SupplyForm } from "../../../../../src/wholesale/supply-form";

export const metadata: Metadata = { title: "How you supply businesses" };

/** How 5 lb bags get to a business, who may ask, and what the shop agrees to. */
export default async function Page({ params }: ShopParams) {
  const { slug } = await params;
  const work = await workFor(slug, "wholesale/settings");
  only(leads(work));
  const { offer, ratesNow } = await askForPage(
    listBusinessAccounts,
    { params: { shop: slug } },
    paths.shop(slug, "wholesale/settings"),
  );
  return (
    <ShopPage work={work} on="Wholesale" back="wholesale" title="How you supply businesses">
      <SupplyForm shop={slug} offer={offer} ratesNow={ratesNow} />
    </ShopPage>
  );
}
