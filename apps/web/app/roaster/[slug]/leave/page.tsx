import { getLeaving } from "@eightblocks/contracts";
import { hasEnded } from "@eightblocks/core/live";
import type { Metadata } from "next";
import { ShopPage } from "../../../../src/frames/shop";
import { paths } from "../../../../src/paths";
import { askForPage } from "../../../../src/server/api";
import { only, type ShopParams, workFor } from "../../../../src/server/work";
import { LeaveForm } from "../../../../src/team/leave-form";

export const metadata: Metadata = { title: "Stop selling here" };

export default async function Page({ params }: ShopParams) {
  const { slug } = await params;
  const work = await workFor(slug, "leave");
  only(work.can.owner);
  const leaving = await askForPage(getLeaving, { params: { shop: slug } }, paths.shop(slug, "leave"));
  return (
    <ShopPage work={work} on="Team" back="team" title="Stop selling here">
      <LeaveForm shop={slug} leaving={leaving} over={hasEnded(work.state)} today={work.today} />
    </ShopPage>
  );
}
