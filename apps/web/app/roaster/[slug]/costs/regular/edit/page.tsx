import { getRegularCost } from "@eightblocks/contracts";
import type { Metadata } from "next";
import { ShopPage } from "../../../../../../src/frames/shop";
import { RegularForm } from "../../../../../../src/numbers/regular-form";
import { paths } from "../../../../../../src/paths";
import { askForPage } from "../../../../../../src/server/api";
import { leads, only, workFor } from "../../../../../../src/server/work";

export const metadata: Metadata = { title: "A regular cost" };

/** One cost that comes back, new or changed (Web 17.4). */
export default async function Page({
  params,
  searchParams,
}: {
  readonly params: Promise<{ slug: string }>;
  readonly searchParams: Promise<{ id?: string }>;
}) {
  const { slug } = await params;
  const { id } = await searchParams;
  const work = await workFor(slug, "costs/regular/edit");
  only(leads(work));
  const cost = id
    ? await askForPage(
        getRegularCost,
        { params: { shop: slug, id } },
        paths.shop(slug, "costs/regular/edit", { id }),
      )
    : null;
  return (
    <ShopPage work={work} on="Costs" back="costs/regular" title={cost ? cost.name : "Add a regular cost"}>
      <RegularForm
        key={id ?? "new"}
        shop={slug}
        today={work.today}
        cost={cost}
        back={paths.shop(slug, "costs/regular")}
      />
    </ShopPage>
  );
}
