import { publicAddresses } from "@eightblocks/contracts";
import type { MetadataRoute } from "next";
import { paths } from "../src/paths";
import { ask } from "../src/server/api";
import { isPublicSite, SITE } from "../src/server/public-site";

export const dynamic = "force-dynamic";

const ALWAYS = [
  "/",
  paths.how,
  paths.help,
  "/for-roasteries",
  "/business",
  "/refunds",
  "/terms",
  "/privacy",
  "/shipping-and-pickup",
];

/** Every page that may stand in a search result (ARCHITECTURE.md, "Being found"). Coffees only while they are on sale. */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  if (!isPublicSite()) return [];
  const { markets } = await ask(publicAddresses, {});
  return [
    ...ALWAYS.map((path) => ({ url: `${SITE}${path}` })),
    ...markets.flatMap((m) => [
      { url: `${SITE}${paths.coffees(m.slug)}` },
      ...(["fruity_bright", "chocolate_nutty", "bold_dark"] as const).map((taste) => ({
        url: `${SITE}${paths.coffees(m.slug, { taste })}`,
      })),
      { url: `${SITE}${paths.roasters(m.slug)}` },
      ...m.areas.map((a) => ({ url: `${SITE}${paths.area(m.slug, a)}` })),
      ...m.roasters.map((r) => ({
        url: `${SITE}${paths.roaster(m.slug, r.slug)}`,
        lastModified: r.changedAt,
      })),
      ...m.coffees.map((c) => ({
        url: `${SITE}${paths.coffee(m.slug, c.shop, c.slug)}`,
        lastModified: c.changedAt,
      })),
    ]),
  ];
}
