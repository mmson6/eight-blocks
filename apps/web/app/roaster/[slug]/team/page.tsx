import { getPhoneAlerts, getTeam } from "@eightblocks/contracts";
import type { Metadata } from "next";
import { ShopPage } from "../../../../src/frames/shop";
import { paths } from "../../../../src/paths";
import { askForPage } from "../../../../src/server/api";
import { type ShopParams, workFor } from "../../../../src/server/work";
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
  const owner = work.can.owner;
  return (
    <ShopPage work={work} on={owner ? "Team" : "Alerts"} title={owner ? "Team" : "Alerts"}>
      <TeamPage
        shop={slug}
        team={team}
        today={work.today}
        owner={owner}
        leads={work.can.manager}
        phone={phone}
        shopHours={work.promises.shopHours}
        numbers={work.can.numbers}
      />
    </ShopPage>
  );
}
