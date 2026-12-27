import { listOurListings } from "@eightblocks/contracts";
import type { Metadata } from "next";
import { OursPage } from "../../../../src/frames/ours";
import { ListingFile } from "../../../../src/ours/listings/file";
import { paths } from "../../../../src/paths";
import { askOurs } from "../../../../src/server/ours";

export const metadata: Metadata = { title: "Import a list" };

/** "Import a list" (Web 10.9) */
export default async function Page() {
  // Only one of us comes in, also when there is nothing to show yet.
  await askOurs(listOurListings, { query: {} }, paths.admin("listings/import"));
  return (
    <OursPage
      on="Listings"
      title="Import a list"
      sub="Roasteries that we collected ourselves. They come in as drafts, and what we have already stays as it is."
      back="listings"
    >
      <ListingFile />
    </OursPage>
  );
}
