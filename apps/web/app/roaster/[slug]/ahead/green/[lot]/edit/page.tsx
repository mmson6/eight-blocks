import { getLot } from "@eightblocks/contracts";
import type { Metadata } from "next";
import { ShopPage } from "../../../../../../../src/frames/shop";
import { LotForm } from "../../../../../../../src/numbers/lot-form";
import { paths } from "../../../../../../../src/paths";
import { askForPage } from "../../../../../../../src/server/api";
import { leads, only, workFor } from "../../../../../../../src/server/work";

export const metadata: Metadata = { title: "Edit a green coffee" };

/** The size of its bags, who sells it, and "there is no more of it" (Web 16.6). */
export default async function Page({ params }: { readonly params: Promise<{ slug: string; lot: string }> }) {
  const { slug, lot } = await params;
  const here = `ahead/green/${lot}/edit`;
  const work = await workFor(slug, here);
  only(leads(work));
  const l = await askForPage(getLot, { params: { shop: slug, id: lot } }, paths.shop(slug, here));
  return (
    <ShopPage work={work} on="Plan ahead" back={`ahead/green/${lot}`} title={l.name}>
      <LotForm shop={slug} lot={l} back={paths.shop(slug, `ahead/green/${lot}`)} />
    </ShopPage>
  );
}
