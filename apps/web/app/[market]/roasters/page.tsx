import { listRoasters, shopStatus } from "@hereabouts/contracts";
import type { Metadata } from "next";
import { SitePage } from "../../../src/frames/site";
import { paths } from "../../../src/paths";
import { ask, askForPage } from "../../../src/server/api";
import { visitor } from "../../../src/server/visitor";
import { RoasterList } from "../../../src/shop/roaster-list";

interface Props {
  readonly params: Promise<{ market: string }>;
  readonly searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const { market } = await params;
  const { markets } = await ask(shopStatus, {});
  const city = markets.find((m) => m.slug === market);
  return {
    title: city ? `Coffee roasters in ${city.name}` : "Local coffee roasters",
    description: "Who roasts coffee near you, on which days, and where you can order for pickup or by mail.",
    openGraph: { images: [paths.picture("city", [market])] },
    alternates: { canonical: paths.roasters(market) },
    ...(Object.keys(await searchParams).length > 0 ? { robots: { index: false } } : {}),
  };
}

/** All roasteries, with a map beside them (Web 1.8, 1.9). */
export default async function RoastersPage({ params, searchParams }: Props) {
  const { market } = await params;
  const query = await searchParams;
  const { place } = await visitor();
  const text = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
  const filter = {
    q: text(query.q)?.slice(0, 60),
    open: text(query.open) === "1" ? ("1" as const) : undefined,
    pickup: text(query.pickup) === "1" ? ("1" as const) : undefined,
  };
  const count = Math.min(60, Math.max(9, Number(text(query.show)) || 9));
  const page = await askForPage(
    listRoasters,
    { query: { market, near: place?.slug, ...filter, from: 0, count } },
    paths.roasters(market),
  );
  return (
    <SitePage on="Roasters" wide>
      <RoasterList page={page} filter={filter} count={count} onMap={text(query.view) === "map"} />
    </SitePage>
  );
}
