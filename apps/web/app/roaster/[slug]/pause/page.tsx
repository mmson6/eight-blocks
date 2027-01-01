import { getToday } from "@eightblocks/contracts";
import { Muted, Panel, SmallTitle, Split, Stack } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { ShopPage } from "../../../../src/frames/shop";
import { paths } from "../../../../src/paths";
import { askForPage } from "../../../../src/server/api";
import { only, type ShopParams, workFor } from "../../../../src/server/work";
import { PauseForm } from "../../../../src/work/pause-form";

export const metadata: Metadata = { title: "Pause new orders" };

/** No new orders for a while (Web 7.16). On a break already it is another end for it. */
export default async function Page({ params }: ShopParams) {
  const { slug } = await params;
  const work = await workFor(slug, "pause");
  only(work.can.manager);
  // We have stopped them, or they leave: nothing on this page could change that.
  const isAway = work.status === "paused" && !work.heldBecause && !work.leaving?.isOver;
  if (!work.takesOrders && !isAway) redirect(paths.shop(slug));
  const today = await askForPage(getToday, { params: { shop: slug } }, paths.shop(slug, "pause"));
  const next = today.roast?.state.is === "roasted" ? today.next : (today.roast ?? today.next);
  return (
    <ShopPage work={work} on="Today" back="" title={isAway ? "Change your break" : "Pause new orders"}>
      <Split
        width={320}
        gap={[28, 64]}
        side={
          <Panel>
            <Stack gap={8}>
              <SmallTitle as="h2">What happens</SmallTitle>
              <Muted as="p" size={16}>
                {next && next.bags > 0
                  ? `The ${w.count(next.bags, "bag")} already in the ${w.day(next.on, work.today)} roast ${next.bags === 1 ? "stays" : "stay"}. `
                  : "What is paid goes on. "}
                New customers see your page, the date you are back, and “Tell me when they are back”.
              </Muted>
            </Stack>
          </Panel>
        }
      >
        <PauseForm
          shop={slug}
          today={work.today}
          was={isAway ? { until: work.pausedUntil, note: work.pauseNote } : null}
        />
      </Split>
    </ShopPage>
  );
}
