import { listAreas } from "@eightblocks/contracts";
import { ButtonLink, Muted, P, Stack, ToolTitle } from "@eightblocks/ui";
import type { Metadata } from "next";
import { SitePage } from "../../../src/frames/site";
import { paths } from "../../../src/paths";
import { PlaceButton } from "../../../src/place/place-button";
import { askForPage } from "../../../src/server/api";
import { visitor } from "../../../src/server/visitor";
import { TellMe } from "../../../src/shop/tell-me";

export const metadata: Metadata = { title: "We are not near you yet", robots: { index: false } };

/** Too far away for now (Web 1.25). The device worked out how far, we never learn where. */
export default async function TooFarPage({
  params,
  searchParams,
}: {
  readonly params: Promise<{ market: string }>;
  readonly searchParams: Promise<{ miles?: string; from?: string }>;
}) {
  const { market } = await params;
  const { miles, from } = await searchParams;
  const { me, place } = await visitor();
  const { market: city } = await askForPage(listAreas, { query: { market } }, `/${market}/too-far`);
  const far = Number(miles) > 0 ? Math.min(12_500, Math.round(Number(miles))) : null;
  const where = from?.slice(0, 60);
  return (
    <SitePage max={620}>
      <Stack gap={[26, 36]}>
        <Stack gap={12}>
          {where ? <Muted>{where}</Muted> : null}
          <ToolTitle>We are not near you yet</ToolTitle>
          <P size={17}>
            No roaster within {city.nearbyMiles} miles of you takes orders here. We start in {city.name}
            {far ? `, ${far.toLocaleString("en-US")} miles from you` : ""}. You can pick up at any of our
            roasters when you visit.
          </P>
        </Stack>
        <TellMe
          wish={{
            about: "area_opens",
            words: where ?? `${far ?? "?"} miles from ${city.name}`,
            market,
          }}
          button="Tell me when you open here"
          email={me?.email ?? null}
          to={paths.told(market)}
        />
        <div className="row row--wrap" style={{ gap: 12 }}>
          <PlaceButton market={city} place={place} className="btn btn--second btn--full-phone">
            Use another place
          </PlaceButton>
          <ButtonLink to={paths.coffees(market)} look="second" full="phone">
            Look around anyway
          </ButtonLink>
        </div>
      </Stack>
    </SitePage>
  );
}
