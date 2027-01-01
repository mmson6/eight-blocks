import { canBeRoasted } from "@eightblocks/core/live";
import { Muted, Panel, SmallTitle, Split, Stack } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { ShopPage } from "../../../../../../src/frames/shop";
import { paths } from "../../../../../../src/paths";
import { type RoastParams, roastFor } from "../../../../../../src/server/roast";
import { workFor } from "../../../../../../src/server/work";
import { OnlySome } from "../../../../../../src/work/roasted";

export const metadata: Metadata = { title: "What came out of the roaster?" };

/** Only some coffees are done (Web 7.17). */
export default async function Page({ params }: RoastParams) {
  const { slug, on } = await params;
  const [work, plan] = await Promise.all([workFor(slug, `roasts/${on}/some`), roastFor(slug, on, "some")]);
  if (!canBeRoasted(plan.state) || plan.orders === 0) redirect(paths.shop(slug, `roasts/${on}`));
  return (
    <ShopPage
      work={work}
      on="Roast plan"
      back={`roasts/${on}`}
      title="What came out of the roaster?"
      sub={plan.on === work.today ? `Today, ${w.monthDay(plan.on)}` : w.day(plan.on, work.today)}
    >
      <Split
        width={320}
        gap={[28, 64]}
        side={
          <Panel>
            <Stack gap={8}>
              <SmallTitle as="h2">A batch went wrong?</SmallTitle>
              <Muted size={16} as="p">
                Choose the next roast. We write to the customers for you. It counts as late, not as a
                cancellation.
              </Muted>
            </Stack>
          </Panel>
        }
      >
        <OnlySome shop={slug} plan={plan} today={work.today} />
      </Split>
    </ShopPage>
  );
}
