import { Stack } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import type { Metadata } from "next";
import { PolicyPage, PolicyParts } from "../../src/help/policy";
import { WhoWeAre } from "../../src/help/who-we-are";
import { visitor } from "../../src/server/visitor";

export const metadata: Metadata = { title: "Terms" };

/** Web 11.9 */
export default async function TermsPage() {
  const { market } = await visitor();
  return (
    <PolicyPage id="terms">
      <Stack gap={[28, 38]}>
        <PolicyParts parts={w.terms(market.promises)} />
        <WhoWeAre />
      </Stack>
    </PolicyPage>
  );
}
