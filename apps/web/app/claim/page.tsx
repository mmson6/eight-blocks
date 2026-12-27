import { findRoastery } from "@eightblocks/contracts";
import type { Metadata } from "next";
import { FindRoastery } from "../../src/claim/find";
import { SitePage } from "../../src/frames/site";
import { ask } from "../../src/server/api";
import { openCity } from "../../src/server/visitor";

export const metadata: Metadata = { title: "Find your roastery" };

/** Web 6.3 */
export default async function Page({ searchParams }: { readonly searchParams: Promise<{ q?: string }> }) {
  const q = ((await searchParams).q ?? "").trim().slice(0, 80);
  const [{ market }, { found }] = await Promise.all([
    openCity(),
    q.length < 2 ? { found: [] } : ask(findRoastery, { query: { q } }),
  ]);
  return (
    <SitePage max={680}>
      <FindRoastery city={market.name} first={q} found={found} />
    </SitePage>
  );
}
