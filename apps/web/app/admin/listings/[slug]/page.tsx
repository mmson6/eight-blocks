import { getOurListing } from "@eightblocks/contracts";
import type { Metadata } from "next";
import { OursPage } from "../../../../src/frames/ours";
import { ListingPage, listingSub } from "../../../../src/ours/listings/one";
import { paths } from "../../../../src/paths";
import { askOurs } from "../../../../src/server/ours";

export const metadata: Metadata = { title: "Listing" };

/** Web 10.10 */
export default async function Page({ params }: { readonly params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const page = await askOurs(getOurListing, { params: { slug } }, paths.admin(`listings/${slug}`));
  return (
    <OursPage on="Listings" title={page.facts.name} sub={listingSub(page)} back="listings">
      <ListingPage page={page} />
    </OursPage>
  );
}
