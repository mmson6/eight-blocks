import { getStore } from "@eightblocks/contracts";
import { ButtonLink, P, Stack } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import type { Metadata } from "next";
import { ShopPage } from "../../../../../src/frames/shop";
import { paths } from "../../../../../src/paths";
import { askForPage } from "../../../../../src/server/api";
import { leads, only, type ShopParams, workFor } from "../../../../../src/server/work";
import { StoreChanges } from "../../../../../src/shelf/store-changes";

export const metadata: Metadata = { title: "Your own store" };

/** What changed in their own store last night (Web 8.20). */
export default async function Page({ params }: ShopParams) {
  const { slug } = await params;
  const work = await workFor(slug, "coffees/changed");
  only(leads(work));
  const store = await askForPage(getStore, { params: { shop: slug } }, paths.shop(slug, "coffees/changed"));
  const { link, changes } = store;
  const looked = link?.lastLookedAt
    ? `Checked ${w.dayAndTime(link.lastLookedAt, work.timeZone, work.today)}`
    : "We look tonight for the first time";
  return (
    <ShopPage
      work={work}
      on="Coffees"
      back="coffees"
      title={changes.length > 0 ? `${w.count(changes.length, "change")} in your own store` : "Your own store"}
      sub={
        link
          ? link.silent
            ? link.looksEveryNight
              ? `${link.url} did not answer last night. We try again tonight.`
              : `${link.url} did not answer three nights in a row, so we stopped asking. Turn it on when it is back.`
            : looked
          : undefined
      }
    >
      {link ? (
        <StoreChanges shop={slug} store={store} />
      ) : (
        <Stack gap={18} className="narrow-tool">
          <P size={17}>
            Tell us the address of your Shopify store once. Then we look every night whether a price changed
            or a coffee is new, and you decide what to take over.
          </P>
          <div>
            <ButtonLink to={paths.shop(slug, "coffees/import")}>Connect it</ButtonLink>
          </div>
        </Stack>
      )}
    </ShopPage>
  );
}
