import { getScale } from "@eightblocks/contracts";
import { ButtonLink, P } from "@eightblocks/ui";
import type { Metadata } from "next";
import { ShopPage } from "../../../../../src/frames/shop";
import { Scale } from "../../../../../src/numbers/scale";
import { paths } from "../../../../../src/paths";
import { askForPage } from "../../../../../src/server/api";
import { only, type ShopParams, workFor } from "../../../../../src/server/work";

export const metadata: Metadata = { title: "Weigh a batch" };

/** Green in, roasted out (Web 16.10). */
export default async function Page({
  params,
  searchParams,
}: ShopParams & { readonly searchParams: Promise<{ coffee?: string }> }) {
  const { slug } = await params;
  const { coffee } = await searchParams;
  const work = await workFor(slug, "roasts/weigh");
  only(work.role !== "accountant");
  const p = await askForPage(getScale, { params: { shop: slug } }, paths.shop(slug, "roasts/weigh"));
  return (
    <ShopPage
      work={work}
      on="Roast plan"
      back="roasts/log"
      title="Weigh a batch"
      actions={
        <ButtonLink look="second" small to={paths.shop(slug, "roasts/log")}>
          Roast log
        </ButtonLink>
      }
    >
      {p.coffees.length === 0 ? (
        <P>There is no coffee on your list yet.</P>
      ) : (
        <Scale key={coffee} shop={slug} page={p} begin={coffee} />
      )}
    </ShopPage>
  );
}
