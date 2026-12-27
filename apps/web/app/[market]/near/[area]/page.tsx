import { getArea } from "@eightblocks/contracts";
import { ButtonLink, Crumbs, OnComputer, P, PageTitle, Section, Split, Stack } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import type { Metadata } from "next";
import { cache } from "react";
import { SitePage } from "../../../../src/frames/site";
import { paths } from "../../../../src/paths";
import { askForPage } from "../../../../src/server/api";
import { Cards } from "../../../../src/shop/cards";
import { areaTitle } from "../../../../src/shop/found";
import { PlaceMap } from "../../../../src/shop/map";
import { RoasterRows } from "../../../../src/shop/rows";

interface Props {
  readonly params: Promise<{ market: string; area: string }>;
}
const load = cache((market: string, area: string) =>
  askForPage(getArea, { params: { area }, query: { market } }, paths.area(market, area)),
);

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const p = await params;
  const { area, market, roasters } = await load(p.market, p.area);
  return {
    title: areaTitle(area, market.city),
    description: `Who roasts coffee in ${area.name}, when they roast, and what you can pick up there.`,
    alternates: { canonical: paths.area(p.market, area.slug) },
    openGraph: { images: [paths.picture("area", [market.slug, area.slug])] },
    // A page with nobody on it helps nobody who searches.
    ...(roasters.length === 0 ? { robots: { index: false } } : {}),
  };
}

const NUMBERS = ["No", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten"];
const inWords = (n: number): string => NUMBERS[n] ?? String(n);

/** One neighborhood (Web 1.10). */
export default async function AreaPage({ params }: Props) {
  const p = await params;
  const { market, area, roasters, open, pickupDays, coffees, around } = await load(p.market, p.area);
  const n = roasters.length;
  const days = pickupDays.map(w.weekdayLong);
  const says = [
    `${inWords(n)} ${n === 1 ? "roaster is" : "roasters are"} in or next to ${area.name}.`,
    open === 0
      ? "None takes orders here yet."
      : `${inWords(open)} ${open === 1 ? "takes" : "take"} orders here${days.length > 0 ? `, and you can pick up ${dayText(pickupDays, days)}` : ""}.`,
  ].join(" ");
  return (
    <SitePage on="Roasters">
      <Stack gap={[36, 64]}>
        <Stack gap={14}>
          <OnComputer>
            <Crumbs path={[{ name: "Roasters", to: paths.roasters(market.slug) }, { name: area.name }]} />
          </OnComputer>
          <PageTitle>Coffee roasters in {area.name}</PageTitle>
          <P size={[17, 19]} style={{ maxWidth: 680 }}>
            {says}
          </P>
        </Stack>
        {n > 0 ? (
          <Split
            width={420}
            side={
              <PlaceMap
                label={`Roasters in ${area.name}`}
                className="map--area"
                zoomButtons={false}
                pins={[
                  ...roasters.flatMap((r) =>
                    r.at
                      ? [
                          {
                            id: r.slug,
                            at: r.at,
                            name: r.name,
                            ...(r.open ? { label: w.shortShop(r.name) } : {}),
                          },
                        ]
                      : [],
                  ),
                  ...(area.at ? [{ id: "area", at: area.at, name: area.name, me: true }] : []),
                ]}
              />
            }
          >
            <RoasterRows roasters={roasters} market={market.slug} today={market.today} />
          </Split>
        ) : null}
        {coffees.length > 0 ? (
          <Section
            title={`Pick up in ${area.name}`}
            more={{ label: "See all", to: paths.coffees(market.slug, { pickup: "1" }) }}
          >
            <Cards coffees={coffees} market={market.slug} today={market.today} cols={4} slide />
          </Section>
        ) : null}
        {around.length > 0 ? (
          <Section title="Nearby">
            <div className="row row--wrap" style={{ gap: 8 }}>
              {around.map((a) => (
                <ButtonLink key={a.slug} to={paths.area(market.slug, a.slug)} look="chip" small>
                  {a.name}, {a.roasters}
                </ButtonLink>
              ))}
            </div>
          </Section>
        ) : null}
      </Stack>
    </SitePage>
  );
}

/** "Wednesday to Sunday", or "Saturday" */
function dayText(numbers: readonly number[], days: readonly string[]): string {
  const inRow = numbers.every((d, i) => i === 0 || (d + 6) % 7 === (((numbers[i - 1] ?? 0) + 6) % 7) + 1);
  if (days.length === 7) return "every day";
  return days.length > 2 && inRow ? `${days[0]} to ${days.at(-1)}` : w.list(days);
}
