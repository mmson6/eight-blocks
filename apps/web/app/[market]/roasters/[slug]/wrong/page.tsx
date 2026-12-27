import { getRoaster } from "@eightblocks/contracts";
import type { Metadata } from "next";
import { WrongForm } from "../../../../../src/claim/wrong-form";
import { SitePage } from "../../../../../src/frames/site";
import { paths } from "../../../../../src/paths";
import { askForPage } from "../../../../../src/server/api";

export const metadata: Metadata = { title: "Something on a page is wrong", robots: { index: false } };

/** Web 6.23 */
export default async function Page({
  params,
  searchParams,
}: {
  readonly params: Promise<{ market: string; slug: string }>;
  readonly searchParams: Promise<{ remove?: string }>;
}) {
  const { market, slug } = await params;
  const { remove } = await searchParams;
  const r = await askForPage(getRoaster, { params: { shop: slug }, query: {} }, paths.wrong(market, slug));
  return (
    <SitePage on="Roasters" max={620}>
      <WrongForm
        market={r.market.slug}
        slug={r.slug}
        name={r.name}
        claimed={r.kind === "shop" || r.confirmedOn !== null}
        first={remove ? "remove_my_page" : "facts"}
      />
    </SitePage>
  );
}
