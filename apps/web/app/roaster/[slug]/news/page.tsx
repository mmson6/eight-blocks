import { getNews } from "@eightblocks/contracts";
import type { Metadata } from "next";
import { NewsToFollowers } from "../../../../src/customers/news";
import { ShopPage } from "../../../../src/frames/shop";
import { paths } from "../../../../src/paths";
import { askForPage } from "../../../../src/server/api";
import { leads, only, type ShopParams, workFor } from "../../../../src/server/work";

export const metadata: Metadata = { title: "Write to your followers" };

/** A few words to everybody who follows the shop (Web 13.2). */
export default async function Page({ params }: ShopParams) {
  const { slug } = await params;
  const work = await workFor(slug, "news");
  only(leads(work));
  const page = await askForPage(getNews, { params: { shop: slug } }, paths.shop(slug, "news"));
  return (
    <ShopPage work={work} on="Announce" title="Write to your followers">
      <NewsToFollowers shop={slug} name={work.name} email={work.me.email} page={page} />
    </ShopPage>
  );
}
