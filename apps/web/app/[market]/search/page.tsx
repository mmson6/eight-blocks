import { search } from "@eightblocks/contracts";
import { ButtonLink, Muted, P, Section, Stack, Title } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import type { Metadata } from "next";
import { SitePage } from "../../../src/frames/site";
import { paths } from "../../../src/paths";
import { askForPage } from "../../../src/server/api";
import { visitor } from "../../../src/server/visitor";
import { Cards, CoffeeLine } from "../../../src/shop/cards";
import { RoasterRows } from "../../../src/shop/rows";
import { SearchField } from "../../../src/shop/search-field";
import { TellMe } from "../../../src/shop/tell-me";

interface Props {
  readonly params: Promise<{ market: string }>;
  readonly searchParams: Promise<{ q?: string | string[] }>;
}
export const metadata: Metadata = { title: "Search", robots: { index: false } };

/** Coffees and roasters by their words (Web 1.17), or what is close in taste (1.18). */
export default async function SearchPage({ params, searchParams }: Props) {
  const { market } = await params;
  const raw = (await searchParams).q;
  const typed = ((Array.isArray(raw) ? raw[0] : raw) ?? "").trim().slice(0, 80);
  const { place, me } = await visitor();
  const page = typed
    ? await askForPage(
        search,
        { query: { market, near: place?.slug, q: typed } },
        paths.search(market, typed),
      )
    : null;
  const today = page?.market.today ?? "";
  const found = page ? page.coffees.length + page.roasters.length : 0;
  return (
    <SitePage bagBar>
      <Stack gap={[36, 64]}>
        <Stack gap={16}>
          <h1 className="sr-only">Search</h1>
          <SearchField market={market} first={typed} />
          {page && found > 0 ? (
            <Muted size={16} role="status">
              {[
                page.coffees.length > 0 ? w.count(page.coffees.length, "coffee") : null,
                page.roasters.length + page.sellers.length > 0
                  ? w.count(page.roasters.length + page.sellers.length, "roaster")
                  : null,
              ]
                .filter(Boolean)
                .join(", ")}
            </Muted>
          ) : null}
          {page && found === 0 ? (
            <Stack gap={16}>
              <Title>No coffee matches “{typed}”</Title>
              <P size={17} style={{ maxWidth: 600 }}>
                {page.place ? `No roaster near ${page.place.name}` : `No roaster in ${page.market.name}`}{" "}
                sells one this week. Try a taste instead, or tell us and we email you if one appears.
              </P>
              <div className="row row--wrap" style={{ gap: 8 }}>
                {page.taste ? (
                  <ButtonLink to={paths.coffees(market, { taste: page.taste })} look="chip" small>
                    {w.taste(page.taste)}
                  </ButtonLink>
                ) : null}
                <ButtonLink to={paths.coffees(market)} look="chip" small>
                  All {w.count(page.coffeesInAll, "coffee")}
                </ButtonLink>
              </div>
              <div style={{ maxWidth: 640 }}>
                <TellMe
                  wish={{ about: "search_match", words: typed, market }}
                  button="Tell me"
                  email={me?.email ?? null}
                  to={paths.told(market)}
                />
              </div>
            </Stack>
          ) : null}
        </Stack>
        {page && page.coffees.length > 0 ? (
          <ul aria-label="Coffees">
            {page.coffees.map((c) => (
              <CoffeeLine key={c.id} coffee={c} market={market} today={today} />
            ))}
          </ul>
        ) : null}
        {page && page.roasters.length > 0 ? (
          <Section title="Roasters">
            <RoasterRows roasters={page.roasters} market={market} today={today} />
          </Section>
        ) : null}
        {page && page.sellers.length > 0 ? (
          <Section title="Roasters who sell it">
            <RoasterRows roasters={page.sellers} market={market} today={today} />
          </Section>
        ) : null}
        {page && page.close.length > 0 ? (
          <Section
            title={found === 0 ? "Closest in taste" : "Close in taste"}
            more={{ label: "See all", to: paths.coffees(market, { taste: page.taste ?? undefined }) }}
          >
            <Cards coffees={page.close} market={market} today={today} cols={4} slide />
          </Section>
        ) : null}
        {page ? null : <P size={17}>Type a coffee, a country, a taste or a roaster.</P>}
      </Stack>
    </SitePage>
  );
}
