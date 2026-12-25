import { listCoffees, shopStatus } from "@hereabouts/contracts";
import { ButtonLink, P, Stack, Text, TextLink, ToolTitle } from "@hereabouts/ui";
import * as w from "@hereabouts/words";
import type { Metadata } from "next";
import { SitePage } from "../../../src/frames/site";
import { paths } from "../../../src/paths";
import { ask, askForPage } from "../../../src/server/api";
import { visitor } from "../../../src/server/visitor";
import { Cards } from "../../../src/shop/cards";
import { type Filter, FilterChips, readFilter } from "../../../src/shop/filters";
import { tasteTitle } from "../../../src/shop/found";

interface Props {
  readonly params: Promise<{ market: string }>;
  readonly searchParams: Promise<Record<string, string | string[] | undefined>>;
}

const titleOf = (f: Filter, near: string | undefined, city: string): [title: string, sub: string | null] =>
  f.when === "ready"
    ? ["Ready now", "Roasted in the last few days. Pick up today, or have it shipped."]
    : f.when === "week"
      ? ["Roasting this week", "Order before each roaster’s time and your coffee goes in that roast."]
      : f.taste === "fruity_bright"
        ? ["Fruity and bright", "Berries, citrus, flowers. Light roasts, mostly."]
        : f.taste === "chocolate_nutty"
          ? ["Chocolate and nutty", "Cocoa, caramel, nuts. Easy to drink every day."]
          : f.taste === "bold_dark"
            ? ["Bold and dark", "Dark chocolate, spice, a full body. Good with milk."]
            : [near ? `Coffee near ${near}` : `Coffee in ${city}`, null];

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const { market } = await params;
  const query = await searchParams;
  const { markets } = await ask(shopStatus, {});
  const city = markets.find((m) => m.slug === market)?.city ?? "local";
  // The three tastes are pages of their own. Every other filter names the list without filters as its real address
  // (ARCHITECTURE.md, "Being found").
  const { taste } = readFilter(query);
  const isTaste = taste !== undefined && Object.keys(query).length === 1;
  return {
    title: isTaste ? tasteTitle(taste, city) : `Fresh coffee from ${city} roasters`,
    description:
      "Every bag shows the day it was roasted, or the day it will be. Pick it up nearby, or have it shipped.",
    alternates: { canonical: paths.coffees(market, isTaste ? { taste } : {}) },
    openGraph: { images: [paths.picture("city", [market])] },
    ...(Object.keys(query).length > 0 && !isTaste ? { robots: { index: false } } : {}),
  };
}

const PAGE = 12;

/** All coffee, ready now, this week, by taste, with filters (Web 1.3 to 1.7). */
export default async function CoffeesPage({ params, searchParams }: Props) {
  const { market } = await params;
  const query = await searchParams;
  const filter = readFilter(query);
  const { place } = await visitor();
  const here = paths.coffees(market, { ...filter });
  const count = Math.min(60, Math.max(PAGE, Number(query.show) || PAGE));
  const page = await askForPage(
    listCoffees,
    {
      query: {
        market,
        near: place?.slug,
        when: filter.when,
        taste: filter.taste,
        miles: place && filter.miles ? Number(filter.miles) : undefined,
        decaf: filter.decaf,
        pickup: filter.pickup,
        from: 0,
        count,
      },
    },
    here,
  );
  const [title, sub] = titleOf(filter, page.place?.name, page.market.name);
  const left = page.total - page.coffees.length;
  return (
    <SitePage on="Coffee" bagBar>
      <Stack gap={[24, 36]}>
        <Stack gap={[10, 14]}>
          <ToolTitle>{title}</ToolTitle>
          <Text tone="muted" size={[16, 18]}>
            {sub ??
              `${w.count(page.total, "coffee")} from ${w.count(page.shops, "roaster")}. The next roast comes first.`}
          </Text>
        </Stack>
        <FilterChips filter={filter} market={page.market} place={place} />
        {page.coffees.length > 0 ? (
          <Cards
            coffees={page.coffees}
            market={market}
            today={page.market.today}
            cols={filter.when === "ready" ? 3 : 4}
            first
          />
        ) : (
          <Stack gap={16}>
            <P size={17}>No coffee fits all of this right now.</P>
            <div>
              <ButtonLink to={paths.coffees(market)} look="second">
                See all coffee
              </ButtonLink>
            </div>
          </Stack>
        )}
        {left > 0 ? (
          <div>
            <ButtonLink
              to={paths.coffees(market, { ...filter, show: String(count + 24) })}
              look="second"
              scroll={false}
            >
              Show {Math.min(left, 24)} more
            </ButtonLink>
          </div>
        ) : null}
        <Text as="p" tone="muted">
          Not sure what you like? <TextLink to={paths.taste()}>Three questions</TextLink>
        </Text>
      </Stack>
    </SitePage>
  );
}
