import { getPlace } from "@hereabouts/contracts";
import type { Metadata } from "next";
import { ShopPage } from "../../../../src/frames/shop";
import { paths } from "../../../../src/paths";
import { askForPage } from "../../../../src/server/api";
import { leads, only, type ShopParams, workFor } from "../../../../src/server/work";
import { PlaceForm } from "../../../../src/setup/place-form";

export const metadata: Metadata = { title: "Pickup and shipping" };

/** Where, when, and whether boxes go out (Web 8.7). */
export default async function Page({ params }: ShopParams) {
  const { slug } = await params;
  const work = await workFor(slug, "pickup");
  only(leads(work));
  const place = await askForPage(getPlace, { params: { shop: slug } }, paths.shop(slug, "pickup"));
  return (
    <ShopPage work={work} on="Pickup and shipping" title="Pickup and shipping">
      <PlaceForm shop={slug} place={place} />
    </ShopPage>
  );
}
