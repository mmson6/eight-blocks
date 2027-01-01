import { getRoaster, type RoasterPage } from "@eightblocks/contracts";
import { Stack } from "@eightblocks/ui";
import type { Metadata } from "next";
import { cache } from "react";
import { SitePage } from "../../../../src/frames/site";
import { paths } from "../../../../src/paths";
import { askForPage } from "../../../../src/server/api";
import { visitor } from "../../../../src/server/visitor";
import { roasterSays, roasterTitle } from "../../../../src/shop/found";
import { RememberShop } from "../../../../src/shop/own-link";
import { Away } from "../../../../src/shop/roaster-away";
import { Listing } from "../../../../src/shop/roaster-listing";
import { About, AtTheCounter, Coffees, Roasts, Story } from "../../../../src/shop/roaster-page";
import { Seller } from "../../../../src/shop/seller";
import { RoasterData } from "../../../../src/shop/structured-data";
import { Warnings } from "../../../../src/shop/warnings";

interface Props {
  readonly params: Promise<{ market: string; slug: string }>;
  readonly searchParams: Promise<{ readonly by?: string | string[]; readonly qr?: string | string[] }>;
}
const load = cache(async (market: string, slug: string) => {
  const { place } = await visitor();
  return askForPage(
    getRoaster,
    { params: { shop: slug }, query: { near: place?.slug } },
    paths.roaster(market, slug),
  );
});

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const p = await params;
  const r = await load(p.market, p.slug);
  return {
    title: roasterTitle(r),
    description: roasterSays(r),
    alternates: { canonical: paths.roaster(r.market.slug, r.slug) },
    openGraph: { images: [paths.picture("roaster", [r.market.slug, r.slug])] },
  };
}

/** The page of a roastery that is here (Web 1.11, 1.24), or of one that has not joined (1.15). */
export default async function RoasterSite({ params, searchParams }: Props) {
  const p = await params;
  const { by, qr } = await searchParams;
  const r = await load(p.market, p.slug);
  const { me } = await visitor();
  const photo = r.photos[0];
  const under = (page: React.ReactNode) =>
    r.warnings.length > 0 ? (
      <Stack gap={[24, 40]}>
        <Warnings warnings={r.warnings} today={r.market.today} />
        {page}
      </Stack>
    ) : (
      page
    );
  if (r.kind === "listing") {
    return (
      <SitePage on="Roasters">
        {under(<Listing roaster={r} email={me?.email ?? null} />)}
        <RoasterData roaster={r} />
      </SitePage>
    );
  }
  return (
    <SitePage
      on="Roasters"
      bagBar
      {...(photo
        ? {
            hero: (
              <img
                className={r.away ? "hero hero--shop hero--away" : "hero hero--shop"}
                src={photo.url}
                alt={photo.alt}
                fetchPriority="high"
              />
            ),
          }
        : {})}
    >
      {typeof by === "string" ? <RememberShop name={by} how={qr ? "qr" : "link"} /> : null}
      {under(r.away ? <Away roaster={r} email={me?.email ?? null} /> : <Shop roaster={r} />)}
      <RoasterData roaster={r} />
    </SitePage>
  );
}

/** The parts of the page, from top to bottom. */
const Shop = ({ roaster: r }: { readonly roaster: RoasterPage }) => (
  <Stack gap={[48, 96]}>
    <Story roaster={r} />
    <Coffees roaster={r} />
    <Roasts roaster={r} />
    <AtTheCounter roaster={r} />
    <About roaster={r} />
    <Seller seller={r.seller} name={r.name} concern={paths.concern(r.market.slug, r.slug)} />
  </Stack>
);
