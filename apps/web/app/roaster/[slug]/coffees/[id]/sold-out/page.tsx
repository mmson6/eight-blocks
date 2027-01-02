import { isOnPage } from "@eightblocks/core/live";
import { Muted, Panel, SmallTitle, Split, Stack } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import type { Metadata } from "next";
import { ShopPage } from "../../../../../../src/frames/shop";
import { type CoffeeParams, coffeeFor } from "../../../../../../src/server/shelf";
import { only, workFor } from "../../../../../../src/server/work";
import { standOf } from "../../../../../../src/shelf/shelf-words";
import { StateForm } from "../../../../../../src/shelf/state-forms";

export const metadata: Metadata = { title: "Sold out" };

/** Sold out for now, or for the season (Web 8.11). */
export default async function Page({ params }: CoffeeParams) {
  const { slug, id } = await params;
  const [work, c] = await Promise.all([
    workFor(slug, `coffees/${id}/sold-out`),
    coffeeFor(slug, id, "sold-out"),
  ]);
  const lead = work.can.manager;
  only(isOnPage(c.state));
  const size = c.sizes.find((s) => s.available);
  return (
    <ShopPage
      work={work}
      on="Coffees"
      back="coffees"
      title={c.name}
      sub={`${standOf(c).words}${size ? `, ${w.price(size.cents)} for ${size.label}` : ""}`}
    >
      <Split
        width={320}
        gap={[28, 64]}
        side={
          <Panel>
            <Stack gap={8}>
              <SmallTitle as="h2">
                {c.ordered > 0
                  ? `${w.count(c.ordered, "bag")} ${c.ordered === 1 ? "is" : "are"} already ordered`
                  : "No bag of it is ordered"}
              </SmallTitle>
              <Muted as="p" size={16}>
                {c.ordered === 0
                  ? "So nobody waits for it."
                  : c.ordered === 1
                    ? "It stays in its roast. If you cannot make it, open the order and choose “I cannot make this order”."
                    : "They stay in their roast. If you cannot make them, open each order and choose “I cannot make this order”."}
              </Muted>
              {c.asked > 0 ? (
                <Muted as="p" size={16}>
                  {c.asked === 1 ? "One person wants" : `${w.sentence(w.numberWord(c.asked))} people want`} to
                  hear when it is back.
                </Muted>
              ) : null}
            </Stack>
          </Panel>
        }
      >
        <StateForm shop={slug} coffee={c} leads={lead} today={work.today} />
      </Split>
    </ShopPage>
  );
}
