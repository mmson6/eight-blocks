import { Stack } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import type { Metadata } from "next";
import { PolicyPage, PolicyParts } from "../../src/help/policy";
import { WhoWeAre } from "../../src/help/who-we-are";

export const metadata: Metadata = {
  title: "Privacy policy",
  description:
    "What we keep about you, who else sees it, for how long, and how you take it along or delete it.",
};

/** Web 11.10 */
export default function PrivacyPage() {
  return (
    <PolicyPage id="privacy">
      <Stack gap={[28, 38]}>
        <PolicyParts parts={w.PRIVACY} />
        <WhoWeAre />
      </Stack>
    </PolicyPage>
  );
}
