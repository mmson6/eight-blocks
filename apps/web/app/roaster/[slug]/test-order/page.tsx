import { getToday } from "@eightblocks/contracts";
import { Facts, Muted, P, Panel, SmallTitle, Split, Stack, State } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import type { Metadata } from "next";
import { ShopPage } from "../../../../src/frames/shop";
import { paths } from "../../../../src/paths";
import { askForPage } from "../../../../src/server/api";
import { shopOrderFor } from "../../../../src/server/shop-order";
import { leads, only, type ShopParams, workFor } from "../../../../src/server/work";
import { PlaceTest, RemoveTest } from "../../../../src/work/buttons";
import { TestSteps } from "../../../../src/work/test-order";

export const metadata: Metadata = { title: "Your test order" };

/** One order that never counts, from both sides (Web 7.22). */
export default async function Page({ params }: ShopParams) {
  const { slug } = await params;
  const work = await workFor(slug, "test-order");
  only(leads(work));
  const { testOrder, fresh } = await askForPage(
    getToday,
    { params: { shop: slug } },
    paths.shop(slug, "test-order"),
  );
  if (!testOrder) {
    return (
      <ShopPage work={work} on="Orders" back="" title="Try it yourself">
        <Stack gap={20} className="narrow-tool">
          <P>Place a test order. No card is charged, and you see each step from both sides.</P>
          <PlaceTest shop={slug} />
        </Stack>
      </ShopPage>
    );
  }
  const order = await shopOrderFor(slug, testOrder);
  const item = order.items[0];
  return (
    <ShopPage
      work={work}
      on="Orders"
      back=""
      title="Your test order"
      sub={fresh ? "Go through it once, before the first real one comes" : "Go through it once more"}
    >
      <Split
        width={340}
        gap={[28, 56]}
        side={
          <Stack gap={16}>
            <Panel>
              <Stack gap={8}>
                <SmallTitle as="h2">It never counts</SmallTitle>
                <Facts
                  rows={[
                    ["Your card", "Not charged"],
                    ["Roast plan", "Not in it"],
                    ["Numbers, tax, payout", "Not in them"],
                    ["Emails", "Only to you"],
                    ["Tomorrow", "It is gone by itself"],
                  ]}
                />
              </Stack>
            </Panel>
            <Panel>
              <Stack gap={8}>
                <SmallTitle as="h2">Let the counter try it too</SmallTitle>
                <Muted as="p">
                  Hand the phone to whoever works on Saturday. One time through takes two minutes, and nobody
                  has to learn it with a customer waiting.
                </Muted>
              </Stack>
            </Panel>
            <RemoveTest shop={slug} number={order.number} />
          </Stack>
        }
      >
        <Stack gap={[20, 28]}>
          <div className="row row--between" style={{ gap: 16 }}>
            <Stack>
              <strong>
                {w.shortName(order.name)}, {item ? `${item.name}, ${item.size}` : ""}
              </strong>
              <Muted>
                Pickup{order.roastOn ? `, as if it were roasted on ${w.day(order.roastOn, work.today)}` : ""}
              </Muted>
            </Stack>
            <State tone="look">Test</State>
          </div>
          <TestSteps shop={slug} order={order} timeZone={work.timeZone} />
        </Stack>
      </Split>
    </ShopPage>
  );
}
