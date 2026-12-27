import { getOurFees, tryOrder } from "@eightblocks/contracts";
import { Split, Stack } from "@eightblocks/ui";
import type { Metadata } from "next";
import { OursPage } from "../../../src/frames/ours";
import { AgreementPanel } from "../../../src/ours/rules/agreement";
import { FeeNotes, PlanTable } from "../../../src/ours/rules/fees";
import { TermsPanel } from "../../../src/ours/rules/terms";
import { TryAnOrder } from "../../../src/ours/rules/try-order";
import { paths } from "../../../src/paths";
import { askOurs, ourMenu } from "../../../src/server/ours";

export const metadata: Metadata = { title: "Fees" };

/** Web 10.13 */
export default async function Page() {
  const here = paths.admin("fees");
  const [page, { can }] = await Promise.all([askOurs(getOurFees, {}, here), ourMenu()]);
  const mayAll = can === "everything";
  const [shop] = page.shops;
  const first = shop
    ? await askOurs(tryOrder, { query: { shop: shop.slug, who: "first", cents: 2200 } }, here)
    : null;
  return (
    <OursPage on="Fees" title="Fees">
      <Split
        width={380}
        gap={[32, 40]}
        side={first ? <TryAnOrder shops={page.shops} today={page.today} first={first} /> : null}
      >
        <Stack gap={[20, 24]}>
          <PlanTable page={page} mayAll={mayAll} />
          <FeeNotes page={page} />
          <AgreementPanel page={page} mayAll={mayAll} />
          <TermsPanel page={page} mayAll={mayAll} />
        </Stack>
      </Split>
    </OursPage>
  );
}
