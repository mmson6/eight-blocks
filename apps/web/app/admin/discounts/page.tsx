import { getOurDiscount, getOurPoints } from "@eightblocks/contracts";
import { Money, Panel, SmallTitle, Split, Stack } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import type { Metadata } from "next";
import { OursPage } from "../../../src/frames/ours";
import { DiscountForm } from "../../../src/ours/rules/discount";
import { PointsForm } from "../../../src/ours/rules/points";
import { paths } from "../../../src/paths";
import { askOurs, ourMenu } from "../../../src/server/ours";

export const metadata: Metadata = { title: "Discounts and points" };

/** Web 10.14 */
export default async function Page() {
  const [page, points, { can }] = await Promise.all([
    askOurs(getOurDiscount, {}, paths.admin("discounts")),
    askOurs(getOurPoints, {}, paths.admin("discounts")),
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
              <Money
                rows={[
                  { label: "Points given", value: w.points(points.last30.given) },
                  {
                    label: `Points used, ${w.points(points.last30.used)}`,
                    value: w.usd(points.last30.usedCents),
                  },
                  { label: "Points that ended", value: w.points(points.last30.ended) },
                  {
                    label: `Out there now, ${w.points(points.out.points)}`,
                    value: w.usd(points.out.worthCents),
                    kind: "total",
                  },
                ]}
              />
            </Stack>
          </Panel>
        }
      >
        <Stack gap={[40, 56]}>
          <DiscountForm
            key={`${page.now?.amountCents}-${page.now?.until}-${page.next?.from}-${page.next?.amountCents}`}
            page={page}
            mayAll={can === "everything"}
          />
          <PointsForm
            key={`${points.now.from}-${points.next?.from}`}
            page={points}
            mayAll={can === "everything"}
          />
        </Stack>
      </Split>
    </OursPage>
  );
}
