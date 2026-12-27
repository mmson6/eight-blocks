import { type Bag, home, lookAtBag } from "@eightblocks/contracts";
import { ButtonLink, P, Stack, ToolTitle } from "@eightblocks/ui";
import type { Metadata } from "next";
import { cookies } from "next/headers";
import { BagPage } from "../../src/bag/bag-page";
import { BAG_COOKIE, readBag } from "../../src/bag/cookie";
import { SitePage } from "../../src/frames/site";
import { paths } from "../../src/paths";
import { ask } from "../../src/server/api";
import { openCity } from "../../src/server/visitor";
import { CoffeeLine } from "../../src/shop/cards";

export const metadata: Metadata = { title: "Your bag", robots: { index: false } };

/** The bag (Web 2.1), with nothing in it (2.2), and with something that changed (2.9). */
export default async function BagSite() {
  const raw = (await cookies()).get(BAG_COOKIE)?.value ?? "";
  const { market, place } = await openCity();
  const wish = readBag(raw);
  const bag: Bag | null =
    wish.lines.length > 0
      ? await ask(lookAtBag, { body: { lines: [...wish.lines], shops: [...wish.shops] } })
      : null;
  const page = await ask(home, { query: { market: market.slug, near: place?.slug } });
  const offers = page.ready.length > 0 ? page.ready : page.week.slice(0, 3);
  return (
    <SitePage>
      <BagPage
        first={{ raw, bag }}
        market={market.slug}
        empty={
          <Stack gap={24}>
            <Stack gap={8}>
              <ToolTitle>Your bag is empty</ToolTitle>
              <P>
                {page.ready.length > 0
                  ? "These bags are roasted and ready to pick up today."
                  : "These go into a roast this week."}
              </P>
            </Stack>
            <ul>
              {offers.map((c) => (
                <CoffeeLine key={c.id} coffee={c} market={market.slug} today={page.market.today} />
              ))}
            </ul>
            <ButtonLink to={paths.coffees(market.slug)} look="second" full>
              See all coffee
            </ButtonLink>
          </Stack>
        }
      />
    </SitePage>
  );
}
