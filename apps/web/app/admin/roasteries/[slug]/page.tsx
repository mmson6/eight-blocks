import { getOurShop } from "@hereabouts/contracts";
import type { Metadata } from "next";
import { OursPage } from "../../../../src/frames/ours";
import { ShopPage, shopSub } from "../../../../src/ours/shops/one";
import { paths } from "../../../../src/paths";
import { askOurs, ourMenu } from "../../../../src/server/ours";

export const metadata: Metadata = { title: "Roastery" };

/** Web 10.8 */
export default async function Page({ params }: { readonly params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const page = await askOurs(getOurShop, { params: { slug } }, paths.admin(`roasteries/${slug}`));
  const { can } = await ourMenu();
  return (
    <OursPage on="Roasteries" title={page.name} sub={shopSub(page)} back="roasteries">
      <ShopPage page={page} mayAll={can === "everything"} />
    </OursPage>
  );
}
