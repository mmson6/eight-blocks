import { getOurLead, lookAtFees } from "@eightblocks/contracts";
import type { Metadata } from "next";
import { OursPage } from "../../../../src/frames/ours";
import { LeadPage } from "../../../../src/ours/listings/lead";
import { paths } from "../../../../src/paths";
import { askOurs } from "../../../../src/server/ours";

export const metadata: Metadata = { title: "Write to a roastery" };

/** Web 10.12 */
export default async function Page({ params }: { readonly params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const here = paths.admin(`activity/${slug}`);
  const lead = await askOurs(getOurLead, { params: { slug } }, here);
  const fees = await askOurs(lookAtFees, { query: { market: lead.market.slug, price: 2200 } }, here);
  return (
    <OursPage on="Listing activity" title={`Write to ${lead.name}`} back="activity">
      <LeadPage lead={lead} fees={fees} />
    </OursPage>
  );
}
