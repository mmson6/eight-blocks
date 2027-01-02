import { getSetup } from "@eightblocks/contracts";
import { isNotOpenYet } from "@eightblocks/core/live";
import type { Metadata } from "next";
import { SetupPage } from "../../../../../src/frames/setup";
import { paths } from "../../../../../src/paths";
import { askForPage } from "../../../../../src/server/api";
import { only, type ShopParams, workFor } from "../../../../../src/server/work";
import { BusinessForm } from "../../../../../src/setup/business-form";

export const metadata: Metadata = { title: "Business details" };

/** Web 6.6 */
export default async function Page({ params }: ShopParams) {
  const { slug } = await params;
  const work = await workFor(slug, "open/business");
  only(work.can.manager);
  const setup = await askForPage(getSetup, { params: { shop: slug } }, paths.shop(slug, "open/business"));
  const back = isNotOpenYet(work.state) ? "open" : "check";
  return (
    <SetupPage work={work} title="Business details" back={back}>
      <BusinessForm shop={slug} name={work.name} setup={setup} today={work.today} back={back} />
    </SetupPage>
  );
}
