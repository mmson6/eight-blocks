import { Stack } from "@hereabouts/ui";
import * as w from "@hereabouts/words";
import type { Metadata } from "next";
import { PolicyPage, PolicyParts } from "../../src/help/policy";
import { WhoWeAre } from "../../src/help/who-we-are";

export const metadata: Metadata = { title: "Terms" };

/** Web 11.9 */
export default function TermsPage() {
  return (
    <PolicyPage id="terms">
      <Stack gap={[28, 38]}>
        <PolicyParts parts={w.TERMS} />
        <WhoWeAre />
      </Stack>
    </PolicyPage>
  );
}
