import { getTypedShop } from "@eightblocks/contracts";
import * as w from "@eightblocks/words";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { SetupPage } from "../../../../src/frames/setup";
import { paths } from "../../../../src/paths";
import { askForPage } from "../../../../src/server/api";
import { only, type ShopParams, workFor } from "../../../../src/server/work";
import { PreparedShop } from "../../../../src/setup/prepared";

export const metadata: Metadata = { title: "Look through it" };

/** What we typed for them, after the first press (Web 6.20). */
export default async function Page({ params }: ShopParams) {
  const { slug } = await params;
  const here = paths.shop(slug, "prepared");
  const work = await workFor(slug, "prepared");
  only(work.role === "owner");
  const t = await askForPage(getTypedShop, { params: { shop: slug } }, here);
  if (t.isFinished) redirect(paths.shop(slug));
  return (
    <SetupPage
      work={work}
      title={`${t.name} is ready for you`}
      sub={`${w.preparedBy(t.by, t.visitedOn)}. Look at each line. Nothing is public and nothing is signed until you say so.`}
    >
      <PreparedShop shop={t} first={null} />
    </SetupPage>
  );
}
