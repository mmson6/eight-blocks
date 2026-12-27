import { getPlace } from "@eightblocks/contracts";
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
  const free = work.status === "page_only";
  return (
    <ShopPage
      work={work}
      on={free ? "Your page" : "Pickup and shipping"}
      title={free ? "Hours and address" : "Pickup and shipping"}
      {...(free ? { back: "" } : {})}
    >
      <PlaceForm shop={slug} place={place} free={free} isPublic={work.isPublic} />
    </ShopPage>
  );
}
