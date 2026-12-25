import type { MetadataRoute } from "next";
import { isPublicSite, SITE } from "../src/server/public-site";

export const dynamic = "force-dynamic";

/**
 * What a search engine need not read (ARCHITECTURE.md, "Being found"). This alone keeps no page out of the results, so every
 * private page also says `noindex` in its header (proxy.ts).
 */
export default function robots(): MetadataRoute.Robots {
  if (!isPublicSite()) return { rules: { userAgent: "*", disallow: "/" } };
  return {
    rules: { userAgent: "*", allow: "/", disallow: "/v1/" },
    sitemap: `${SITE}/sitemap.xml`,
  };
}
