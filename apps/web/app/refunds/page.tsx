import { P, Stack, Table } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import type { Metadata } from "next";
import { PolicyPage } from "../../src/help/policy";
import { visitor } from "../../src/server/visitor";

export const metadata: Metadata = {
  title: "Refunds",
  description: "What happened, and what you get: a new bag or your money, and when.",
};

/** Web 11.3 */
export default async function RefundsPage() {
  const { market } = await visitor();
  return (
    <PolicyPage id="refunds">
      <Stack gap={[20, 28]}>
        <P size={17}>{w.REFUNDS_FIRST}</P>
        <Table
          caption="What happened, and what you get"
          columns={[{ name: "What happened", width: "54%" }, { name: "What you get" }]}
          rows={w.refunds(market.promises).map(([what, get]) => ({
            key: what,
            cells: [what, get],
            phone: { title: what, sub: get },
          }))}
        />
        <P>{w.refundsLast(market.promises)}</P>
      </Stack>
    </PolicyPage>
  );
}
