import { getPreparedShop } from "@eightblocks/contracts";
import * as w from "@eightblocks/words";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { OursPage } from "../../../../../src/frames/ours";
import { PrepareShop } from "../../../../../src/ours/shops/prepare";
import { paths } from "../../../../../src/paths";
import { askOurs } from "../../../../../src/server/ours";

export const metadata: Metadata = { title: "Prepare a shop" };

/** Web 10.23 */
export default async function Page({ params }: { readonly params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const t = await askOurs(getPreparedShop, { params: { slug } }, paths.admin(`roasteries/${slug}/prepare`));
  // Its owner has pressed the button, so it is a shop like every other one now.
  if (t.state === "opened") redirect(paths.admin(`roasteries/${slug}`));
  return (
    <OursPage
      on="Roasteries"
      title={`Prepare ${t.name}`}
      sub={`${t.address ? `${t.address}. ` : ""}Visited ${w.day(t.visitedOn, t.today)}`}
      back="roasteries"
    >
      <PrepareShop shop={t} />
    </OursPage>
  );
}
