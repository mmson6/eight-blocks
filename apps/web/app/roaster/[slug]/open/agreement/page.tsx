import { getAgreement } from "@eightblocks/contracts";
import { isNotOpenYet } from "@eightblocks/core/live";
import type { Metadata } from "next";
import { SetupPage } from "../../../../../src/frames/setup";
import { paths } from "../../../../../src/paths";
import { askForPage } from "../../../../../src/server/api";
import { only, type ShopParams, workFor } from "../../../../../src/server/work";
import { AgreementForm } from "../../../../../src/setup/agreement-form";

export const metadata: Metadata = { title: "Our agreement" };

/** Web 6.7 */
export default async function Page({ params }: ShopParams) {
  const { slug } = await params;
  const work = await workFor(slug, "open/agreement");
  only(work.can.manager);
  const agreement = await askForPage(
    getAgreement,
    { params: { shop: slug } },
    paths.shop(slug, "open/agreement"),
  );
  const back = isNotOpenYet(work.state) ? "open" : "";
  return (
    <SetupPage
      work={work}
      title="Our agreement"
      sub="The short version. The full text is below it and is the one that counts."
      back={back}
    >
      <AgreementForm shop={slug} agreement={agreement} owner={work.can.owner} back={back} />
    </SetupPage>
  );
}
