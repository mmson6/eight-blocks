import { getAgreement } from "@eightblocks/contracts";
import type { Metadata } from "next";
import { gettingReady, SetupPage } from "../../../../../src/frames/setup";
import { paths } from "../../../../../src/paths";
import { askForPage } from "../../../../../src/server/api";
import { leads, only, type ShopParams, workFor } from "../../../../../src/server/work";
import { AgreementForm } from "../../../../../src/setup/agreement-form";

export const metadata: Metadata = { title: "Our agreement" };

/** Web 6.7 */
export default async function Page({ params }: ShopParams) {
  const { slug } = await params;
  const work = await workFor(slug, "open/agreement");
  only(leads(work));
  const agreement = await askForPage(
    getAgreement,
    { params: { shop: slug } },
    paths.shop(slug, "open/agreement"),
  );
  const back = gettingReady(work) ? "open" : "";
  return (
    <SetupPage
      work={work}
      title="Our agreement"
      sub="The short version. The full text is below it and is the one that counts."
      back={back}
    >
      <AgreementForm shop={slug} agreement={agreement} owner={work.role === "owner"} back={back} />
    </SetupPage>
  );
}
