import { getTeam } from "@eightblocks/contracts";
import type { Metadata } from "next";
import { ShopPage } from "../../../../src/frames/shop";
import { paths } from "../../../../src/paths";
import { askForPage } from "../../../../src/server/api";
import { type ShopParams, seesMoney, workFor } from "../../../../src/server/work";
import { TeamPage } from "../../../../src/team/team-page";

export const metadata: Metadata = { title: "Team" };

/** The team for an owner, and for everybody what they hear about (Web 9.4). */
export default async function Page({ params }: ShopParams) {
  const { slug } = await params;
  const work = await workFor(slug, "team");
  const team = await askForPage(getTeam, { params: { shop: slug } }, paths.shop(slug, "team"));
  const owner = work.role === "owner";
  return (
    <ShopPage work={work} on={owner ? "Team" : "Alerts"} title={owner ? "Team" : "Alerts"}>
      <TeamPage shop={slug} team={team} today={work.today} owner={owner} numbers={seesMoney(work)} />
    </ShopPage>
  );
}
