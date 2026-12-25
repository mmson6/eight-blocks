import { getOurDiscount } from "@hereabouts/contracts";
import { Money, Panel, SmallTitle, Split, Stack } from "@hereabouts/ui";
import * as w from "@hereabouts/words";
import type { Metadata } from "next";
import { OursPage } from "../../../src/frames/ours";
import { DiscountForm } from "../../../src/ours/rules/discount";
import { paths } from "../../../src/paths";
import { askOurs, ourMenu } from "../../../src/server/ours";

export const metadata: Metadata = { title: "Discounts and points" };

/** Web 10.14 */
export default async function Page() {
  const [page, { can }] = await Promise.all([
    askOurs(getOurDiscount, {}, paths.admin("discounts")),
    ourMenu(),
  ]);
  const { last30 } = page;
  return (
    <OursPage on="Discounts and points" title="Discounts and points">
      <Split
        width={320}
        gap={[32, 40]}
        side={
          <Panel>
            <Stack gap={12}>
              <SmallTitle as="h2">Last 30 days</SmallTitle>
              <Money
                rows={[
                  { label: "Discounts used", value: last30.used },
                  { label: "Cost to us", value: w.usd(last30.costCents) },
                  { label: "Commission on those orders", value: w.usd(last30.commissionCents) },
                  { label: "Blocked as not a first order", value: last30.blocked },
                ]}
              />
            </Stack>
          </Panel>
        }
      >
        <DiscountForm
          key={`${page.now?.amountCents}-${page.now?.until}-${page.next?.from}-${page.next?.amountCents}`}
          page={page}
          mayAll={can === "everything"}
        />
      </Split>
    </OursPage>
  );
}
