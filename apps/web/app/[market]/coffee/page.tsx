import { listCoffees } from "@hereabouts/contracts";
import { ButtonLink, P, Stack, Text, ToolTitle } from "@hereabouts/ui";
import * as w from "@hereabouts/words";
import type { Metadata } from "next";
import { SitePage } from "../../../src/frames/site";
import { paths } from "../../../src/paths";
import { askForPage } from "../../../src/server/api";
import { visitor } from "../../../src/server/visitor";
import { Cards } from "../../../src/shop/cards";
import { type Filter, FilterChips, readFilter } from "../../../src/shop/filters";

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
  const filtered = Object.keys(await searchParams).length > 0;
  return {
    title: "Fresh coffee from local roasters",
    // The list without filters is the real address of all of them (ARCHITECTURE.md, "Being found").
    alternates: { canonical: paths.coffees(market) },
    ...(filtered ? { robots: { index: false } } : {}),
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
      </Stack>
    </SitePage>
  );
}
