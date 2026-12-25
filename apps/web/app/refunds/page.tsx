import { P, Stack, Table } from "@hereabouts/ui";
import * as w from "@hereabouts/words";
import type { Metadata } from "next";
import { PolicyPage } from "../../src/help/policy";

export const metadata: Metadata = {
  title: "Refunds",
  description: "What happened, and what you get: a new bag or your money, and when.",
};

/** Web 11.3 */
export default function RefundsPage() {
  return (
    <PolicyPage id="refunds">
      <Stack gap={[20, 28]}>
        <P size={17}>{w.REFUNDS_FIRST}</P>
        <Table
          caption="What happened, and what you get"
          columns={[{ name: "What happened", width: "54%" }, { name: "What you get" }]}
          rows={w.REFUNDS.map(([what, get]) => ({
            key: what,
            cells: [what, get],
            phone: { title: what, sub: get },
          }))}
        />
        <P>{w.REFUNDS_LAST}</P>
      </Stack>
    </PolicyPage>
  );
}
