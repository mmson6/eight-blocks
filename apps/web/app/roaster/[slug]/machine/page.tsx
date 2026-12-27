import { getMachine } from "@eightblocks/contracts";
import type { Metadata } from "next";
import { ShopPage } from "../../../../src/frames/shop";
import { paths } from "../../../../src/paths";
import { askForPage } from "../../../../src/server/api";
import { leads, only, type ShopParams, workFor } from "../../../../src/server/work";
import { MachineForm } from "../../../../src/setup/machine-form";

export const metadata: Metadata = { title: "Your roaster" };

/** Four numbers, once (Web 8.25). */
export default async function Page({ params }: ShopParams) {
  const { slug } = await params;
  const work = await workFor(slug, "machine");
  only(leads(work));
  const machine = await askForPage(getMachine, { params: { shop: slug } }, paths.shop(slug, "machine"));
  return (
    <ShopPage work={work} on="Roast days" back="days" title="Your roaster" sub="Four numbers, once">
      <MachineForm shop={slug} machine={machine} />
    </ShopPage>
  );
}
