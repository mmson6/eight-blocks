import { listLostBoxes } from "@eightblocks/contracts";
import * as w from "@eightblocks/words";
import type { Metadata } from "next";
import { OursPage } from "../../../../src/frames/ours";
import { claimsTitle } from "../../../../src/ours/claims-title";
import { LostBoxesPage } from "../../../../src/ours/lost-boxes";
import { paths } from "../../../../src/paths";
import { askOurs } from "../../../../src/server/ours";

export const metadata: Metadata = { title: "Boxes the mail lost" };

/** Web 10.27 */
export default async function Page() {
  const page = await askOurs(listLostBoxes, {}, paths.admin("problems/boxes"));
  return (
    <OursPage
      on="Problems"
      title={claimsTitle(page)}
      sub={page.toGetBackCents > 0 ? `${w.usd(page.toGetBackCents)} to get back` : undefined}
      back="problems"
    >
      <LostBoxesPage page={page} />
    </OursPage>
  );
}
