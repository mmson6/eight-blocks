import { lookAtFees } from "@eightblocks/contracts";
import { ButtonLink, P, Stack, ToolTitle } from "@eightblocks/ui";
import type { Metadata } from "next";
import { Calculator } from "../../../src/claim/calculator";
import { SitePage } from "../../../src/frames/site";
import { paths } from "../../../src/paths";
import { ask } from "../../../src/server/api";
import { openCity } from "../../../src/server/visitor";

export const metadata: Metadata = {
  title: "What would you keep?",
  description: "Your price, your orders, your regulars: what arrives at your bank, after every fee.",
};

/** Web 6.2 */
export default async function Page() {
  const { market } = await openCity();
  const fees = await ask(lookAtFees, { query: { market: market.slug } });
  return (
    <SitePage>
      <Stack gap={[24, 36]}>
        <Stack gap={8}>
          <ToolTitle>What would you keep?</ToolTitle>
          <P style={{ maxWidth: 640 }}>
            Move the sliders to your own numbers. Everything here is after our commission and the card fee.
          </P>
        </Stack>
        <Calculator market={market.slug} fees={fees} />
        <div>
          <ButtonLink full="phone" to={paths.claim()}>
            Find my roastery
          </ButtonLink>
        </div>
      </Stack>
    </SitePage>
  );
}
