import { getGreenHere } from "@eightblocks/contracts";
import type { Metadata } from "next";
import { ShopPage } from "../../../../src/frames/shop";
import { GreenIsHere } from "../../../../src/numbers/green-is-here";
import { paths } from "../../../../src/paths";
import { askForPage } from "../../../../src/server/api";
import { only, type ShopParams, workFor } from "../../../../src/server/work";

export const metadata: Metadata = { title: "Green coffee arrived" };

/** For whoever unloads it (roasters 5.12). No price stands on this page: whoever leads the shop types it later. */
export default async function Page({ params }: ShopParams) {
  const { slug } = await params;
  const work = await workFor(slug, "green");
  only(work.role !== "accountant");
  const p = await askForPage(getGreenHere, { params: { shop: slug } }, paths.shop(slug, "green"));
  return (
    <ShopPage
      work={work}
      on="Roast plan"
      back="roasts"
      title="Green coffee arrived"
      sub="Say what stands in the shop now. The price can wait."
    >
      <GreenIsHere shop={slug} page={p} />
    </ShopPage>
  );
}
