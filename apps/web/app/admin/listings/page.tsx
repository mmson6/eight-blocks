import { ListingsShown, listOurListings } from "@eightblocks/contracts";
import { ButtonLink, Stack } from "@eightblocks/ui";
import type { Metadata } from "next";
import { OursPage } from "../../../src/frames/ours";
import { FindListing, ListingTable, ListingTabs, MoreListings } from "../../../src/ours/listings/list";
import { paths } from "../../../src/paths";
import { type Words, word } from "../../../src/server/order";
import { askOurs } from "../../../src/server/ours";

export const metadata: Metadata = { title: "Listings" };

/** Web 10.9 */
export default async function Page({ searchParams }: { readonly searchParams: Words }) {
  const [wish, words, start] = await Promise.all([
    word(searchParams, "show"),
    word(searchParams, "q"),
    word(searchParams, "from"),
  ]);
  const show = ListingsShown.catch("all").parse(wish ?? "all");
  const q = (words ?? "").slice(0, 80);
  const from = Math.max(0, Number.parseInt(start ?? "0", 10) || 0);
  const page = await askOurs(
    listOurListings,
    { query: { show, from, ...(q ? { q } : {}) } },
    paths.admin("listings", { show: wish, q: words, from: start }),
  );
  return (
    <OursPage
      on="Listings"
      title="Listings"
      actions={
        <>
          <ButtonLink look="second" small to={paths.admin("listings/import")}>
            Import a list
          </ButtonLink>
          <ButtonLink small to={paths.admin("listings/new")}>
            Add a listing
          </ButtonLink>
        </>
      }
    >
      <Stack gap={20}>
        <ListingTabs on={show} counts={page.counts} />
        {show === "suggested" ? null : <FindListing q={q} show={show} />}
        <ListingTable page={page} show={show} q={q} />
        <MoreListings page={page} show={show} q={q} from={from} />
      </Stack>
    </OursPage>
  );
}
