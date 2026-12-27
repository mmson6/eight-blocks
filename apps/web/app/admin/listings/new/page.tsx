import { getOurPlaces, getOurSuggestion } from "@eightblocks/contracts";
import { Stack } from "@eightblocks/ui";
import type { Metadata } from "next";
import { OursPage } from "../../../../src/frames/ours";
import { ListingForm } from "../../../../src/ours/listings/form";
import { Suggested } from "../../../../src/ours/listings/suggested";
import { paths } from "../../../../src/paths";
import { type Words, word } from "../../../../src/server/order";
import { askOurs } from "../../../../src/server/ours";

export const metadata: Metadata = { title: "Add a listing" };

/** A new listing, from nothing or from what somebody missed (Web 10.9, 6.13). */
export default async function Page({ searchParams }: { readonly searchParams: Words }) {
  const from = await word(searchParams, "from");
  const here = paths.admin("listings/new", { from });
  const s = from ? await askOurs(getOurSuggestion, { params: { id: from } }, here) : null;
  const { markets } = await askOurs(getOurPlaces, {}, here);
  const start = s
    ? {
        name: s.name,
        street: s.street ?? "",
        town: s.town ?? "",
        postalCode: s.postalCode ?? "",
        website: (s.website ?? "").replace(/^https?:\/\//, ""),
        instagram: s.instagram ?? "",
        sourceNote: `From ${s.person}, ${s.email}`,
      }
    : { town: markets[0]?.town ?? "" };
  return (
    <OursPage
      on="Listings"
      title="Add a listing"
      sub="Only facts that anybody can read. No words and no photos from their website."
      back="listings"
    >
      <div style={{ maxWidth: 760 }}>
        <Stack gap={[24, 32]}>
          {s ? <Suggested suggestion={s} /> : null}
          {s && !s.isOpen ? null : (
            <ListingForm
              slug={null}
              start={start}
              areas={markets.flatMap((m) => m.areas)}
              isDraft
              {...(s ? { suggestionId: s.id } : {})}
            />
          )}
        </Stack>
      </div>
    </OursPage>
  );
}
