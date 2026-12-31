import { getTeam } from "@eightblocks/contracts";
import type { Metadata } from "next";
import { ShopPage } from "../../../../../src/frames/shop";
import { paths } from "../../../../../src/paths";
import { askForPage } from "../../../../../src/server/api";
import { only, type ShopParams, workFor } from "../../../../../src/server/work";
import { HandOverPage } from "../../../../../src/team/hand-over";

export const metadata: Metadata = { title: "Hand over the roastery" };

/** Web 9.7, and the page behind the button of 5.75. */
export default async function Page({ params }: ShopParams) {
  const { slug } = await params;
  const work = await workFor(slug, "team/hand-over");
  only(work.role === "owner");
  const team = await askForPage(getTeam, { params: { shop: slug } }, paths.shop(slug, "team/hand-over"));
  return (
    <ShopPage work={work} on="Team" back="team" title="Hand over the roastery">
      <HandOverPage
        shop={slug}
        name={work.name}
        handOver={team.handOver}
        today={work.today}
        hasCafes={work.wholesale.on}
      />
    </ShopPage>
  );
}
