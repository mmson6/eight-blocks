import { getScorecard } from "@eightblocks/contracts";
import type { Metadata } from "next";
import { ScorecardOfShop } from "../../../../src/customers/scorecard";
import { ShopPage } from "../../../../src/frames/shop";
import { paths } from "../../../../src/paths";
import { askForPage } from "../../../../src/server/api";
import { leads, only, type ShopParams, workFor } from "../../../../src/server/work";

export const metadata: Metadata = { title: "Scorecard" };

/** How well the shop keeps what its page promises (Web 13.3). Between the shop and us. */
export default async function Page({ params }: ShopParams) {
  const { slug } = await params;
  const work = await workFor(slug, "scorecard");
  only(leads(work));
  const card = await askForPage(getScorecard, { params: { shop: slug } }, paths.shop(slug, "scorecard"));
  return (
    <ShopPage work={work} on="Scorecard" title="Scorecard">
      <ScorecardOfShop shop={slug} card={card} />
    </ShopPage>
  );
}
