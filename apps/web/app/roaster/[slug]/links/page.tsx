import { getLinks } from "@eightblocks/contracts";
import type { Metadata } from "next";
import { ShopPage } from "../../../../src/frames/shop";
import { paths } from "../../../../src/paths";
import { askForPage } from "../../../../src/server/api";
import { site } from "../../../../src/server/site";
import { leads, only, type ShopParams, workFor } from "../../../../src/server/work";
import { LinksPage } from "../../../../src/setup/links";

export const metadata: Metadata = { title: "QR code and links" };

/** The card for the counter, the short address, their own customers (Web 8.9). */
export default async function Page({ params }: ShopParams) {
  const { slug } = await params;
  const work = await workFor(slug, "links");
  only(leads(work));
  const links = await askForPage(getLinks, { params: { shop: slug } }, paths.shop(slug, "links"));
  return (
    <ShopPage work={work} on="QR and links" title="QR code and links">
      <LinksPage shop={slug} name={work.name} site={await site()} links={links} />
    </ShopPage>
  );
}
