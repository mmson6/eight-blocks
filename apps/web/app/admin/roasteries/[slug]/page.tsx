import { getOurShop } from "@eightblocks/contracts";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { OursPage } from "../../../../src/frames/ours";
import { ShopPage, shopSub } from "../../../../src/ours/shops/one";
import { paths } from "../../../../src/paths";
import { askOurs, ourMenu } from "../../../../src/server/ours";

export const metadata: Metadata = { title: "Roastery" };

/** Web 10.8 */
export default async function Page({ params }: { readonly params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const page = await askOurs(getOurShop, { params: { slug } }, paths.admin(`roasteries/${slug}`));
  // Nobody owns it yet: there is one page for it, the one on which we type it in.
  if (page.inList.is === "prepared") redirect(paths.admin(`roasteries/${slug}/prepare`));
  const { can } = await ourMenu();
  return (
    <OursPage on="Roasteries" title={page.name} sub={shopSub(page)} back="roasteries">
      <ShopPage page={page} mayAll={can === "everything"} />
    </OursPage>
  );
}
