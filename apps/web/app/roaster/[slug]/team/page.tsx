import { getPhoneAlerts, getTeam } from "@eightblocks/contracts";
import type { Metadata } from "next";
import { ShopPage } from "../../../../src/frames/shop";
import { paths } from "../../../../src/paths";
import { askForPage } from "../../../../src/server/api";
import { leads, type ShopParams, seesMoney, workFor } from "../../../../src/server/work";
import { TeamPage } from "../../../../src/team/team-page";

export const metadata: Metadata = { title: "Team" };

/** The team for an owner, and for everybody what they hear about (Web 9.4). */
export default async function Page({ params }: ShopParams) {
  const { slug } = await params;
  const work = await workFor(slug, "team");
  const [team, phone] = await Promise.all([
    askForPage(getTeam, { params: { shop: slug } }, paths.shop(slug, "team")),
    askForPage(getPhoneAlerts, { params: { shop: slug } }, paths.shop(slug, "team")),
  ]);
  const owner = work.role === "owner";
  return (
    <ShopPage work={work} on={owner ? "Team" : "Alerts"} title={owner ? "Team" : "Alerts"}>
      <TeamPage
        shop={slug}
        team={team}
        today={work.today}
        owner={owner}
        leads={leads(work)}
        phone={phone}
        numbers={seesMoney(work)}
      />
    </ShopPage>
  );
}
