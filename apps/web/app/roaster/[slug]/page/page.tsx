import { getPageOfShop } from "@eightblocks/contracts";
import type { Metadata } from "next";
import { ShopPage } from "../../../../src/frames/shop";
import { paths } from "../../../../src/paths";
import { askForPage } from "../../../../src/server/api";
import { site } from "../../../../src/server/site";
import { leads, only, type ShopParams, workFor } from "../../../../src/server/work";
import { PageForm } from "../../../../src/setup/page-form";

export const metadata: Metadata = { title: "Your page" };

/** What stands on the public page (Web 8.8). */
export default async function Page({ params }: ShopParams) {
  const { slug } = await params;
  const work = await workFor(slug, "page");
  only(leads(work));
  const page = await askForPage(getPageOfShop, { params: { shop: slug } }, paths.shop(slug, "page"));
  return (
    <ShopPage
      work={work}
      on="Your page"
      title="Your page"
      {...(work.status === "page_only" ? { back: "" } : {})}
    >
      <PageForm
        shop={slug}
        site={await site()}
        page={page}
        sells={work.status === "active" || work.status === "paused"}
        free={work.status === "page_only"}
      />
    </ShopPage>
  );
}
