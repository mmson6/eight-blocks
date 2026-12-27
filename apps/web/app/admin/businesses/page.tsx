import { listOurBusinesses } from "@eightblocks/contracts";
import { Stack } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import type { Metadata } from "next";
import { OursPage } from "../../../src/frames/ours";
import { BusinessTable, UnpaidInvoices } from "../../../src/ours/businesses";
import { paths } from "../../../src/paths";
import { askOurs } from "../../../src/server/ours";

export const metadata: Metadata = { title: "Businesses" };

/** Cafés and offices that buy 5 lb bags here (docs/WHOLESALE.md). */
export default async function Page() {
  const page = await askOurs(listOurBusinesses, {}, paths.admin("businesses"));
  const { orders, coffeeCents, feeCents } = page.month;
  return (
    <OursPage
      on="Businesses"
      title="Businesses"
      sub={
        orders === 0
          ? "Cafés and offices that buy 5 lb bags. Nothing went out in the last 30 days"
          : `Last 30 days: ${w.count(orders, "delivery", "deliveries")}, ${w.whole(coffeeCents)} of coffee, ${w.usd(feeCents)} of it ours`
      }
    >
      <Stack gap={[28, 36]}>
        <UnpaidInvoices page={page} />
        <BusinessTable page={page} />
      </Stack>
    </OursPage>
  );
}
