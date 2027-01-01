import { getReport } from "@eightblocks/contracts";
import { SECOND_LOOK_DAYS } from "@eightblocks/core/live";
import { Muted, Panel, Stack, Text } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { SitePage } from "../../../../../../src/frames/site";
import { LookAgain } from "../../../../../../src/orders/report-actions";
import { Top } from "../../../../../../src/orders/top";
import { paths } from "../../../../../../src/paths";
import { askForPage } from "../../../../../../src/server/api";
import { orderFor } from "../../../../../../src/server/order";

export const metadata: Metadata = { title: "Ask us to look again", robots: { index: false } };

/** We said no, and they ask once more (Web 3.16). */
export default async function Page({ params }: { readonly params: Promise<{ number: string; id: string }> }) {
  const { number, id } = await params;
  const here = `report/${id}/again`;
  const order = await orderFor(number, here);
  const report = await askForPage(
    getReport,
    { params: { number: order.number, id } },
    paths.order(number, here),
  );
  const { state } = report;
  if (state.is !== "said_no" || !state.mayAskAgain) redirect(paths.order(number, `report/${id}`));
  const zone = order.shop.timeZone;
  const said =
    report.answer ??
    (report.answers.before
      ? `Taste is covered once per customer, and we refunded a taste report on ${w.day(report.answers.before, order.today)}.`
      : "What you told us did not fit our rules for a refund.");
  return (
    <SitePage on="Orders" back={paths.order(number)} max={620}>
      <Stack gap={[28, 40]}>
        <Top small={`${report.itemName ?? order.shop.name}, ${order.number}`} title="Ask us to look again">
          A person reads all of it again, with what you add, and answers within {SECOND_LOOK_DAYS} working
          days. That answer is final.
        </Top>
        <Panel>
          <Stack gap={4}>
            <Text strong>
              Our first answer
              {state.at ? `, ${w.day(w.dayAt(state.at, zone), order.today)}` : ""}
            </Text>
            <Muted size={16}>{said}</Muted>
          </Stack>
        </Panel>
        <LookAgain order={order} id={id} />
      </Stack>
    </SitePage>
  );
}
