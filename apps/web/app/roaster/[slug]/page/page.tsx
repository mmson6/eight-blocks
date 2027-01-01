import { getPageOfShop } from "@eightblocks/contracts";
import { isNotOpenYet } from "@eightblocks/core/live";
import type { Metadata } from "next";
import { ShopPage } from "../../../../src/frames/shop";
import { paths } from "../../../../src/paths";
import { askForPage } from "../../../../src/server/api";
import { site } from "../../../../src/server/site";
import { only, type ShopParams, workFor } from "../../../../src/server/work";
import { PageForm } from "../../../../src/setup/page-form";

export const metadata: Metadata = { title: "Your page" };

/** What stands on the public page (Web 8.8). */
export default async function Page({ params }: ShopParams) {
  const { slug } = await params;
  const work = await workFor(slug, "page");
  only(work.can.manager);
  const page = await askForPage(getPageOfShop, { params: { shop: slug } }, paths.shop(slug, "page"));
  return (
    <ShopPage
      work={work}
      on="Your page"
      title="Your page"
      {...(work.state.is === "page_only" ? { back: "" } : {})}
    >
      <PageForm
        shop={slug}
        site={await site()}
        page={page}
        sells={!isNotOpenYet(work.state) && work.state.is !== "closed"}
        free={work.state.is === "page_only"}
      />
    </ShopPage>
  );
}
