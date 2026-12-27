import { getOurShop } from "@eightblocks/contracts";
import { P, Stack } from "@eightblocks/ui";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { OursPage } from "../../../../../src/frames/ours";
import { paths } from "../../../../../src/paths";
import { askOurs } from "../../../../../src/server/ours";

export const metadata: Metadata = { title: "Their numbers" };

/** The numbers of a shop, while its owner lets us look (Web 18.6). We read the owner's own pages, and change nothing. */
export default async function Page({ params }: { readonly params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const here = paths.admin(`roasteries/${slug}/numbers`);
  const page = await askOurs(getOurShop, { params: { slug } }, here);
  if (page.lookUntil) redirect(paths.shop(slug, "review"));
  return (
    <OursPage on="Roasteries" title={`${page.name}: numbers`} back={`roasteries/${slug}`}>
      <Stack gap={14}>
        <P size={17}>Nobody of us can see them right now.</P>
        <P size={17}>
          Only an owner can let us look: Sources, at the end of the page, “Let one of us look at my numbers
          until tonight”. It ends by itself that evening, and we can change nothing.
        </P>
      </Stack>
    </OursPage>
  );
}
