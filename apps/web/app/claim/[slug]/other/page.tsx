import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { OtherWays } from "../../../../src/claim/other-ways";
import { SitePage } from "../../../../src/frames/site";
import { paths } from "../../../../src/paths";
import { type ClaimParams, claimOf, pageOfClaim } from "../../../../src/server/claim";
import { visitor } from "../../../../src/server/visitor";

export const metadata: Metadata = { title: "Other ways to prove it", robots: { index: false } };

const WAYS = ["word", "instagram", "visit", "license"] as const;

/** Web 6.17 */
export default async function Page({
  params,
  searchParams,
}: ClaimParams & { readonly searchParams: Promise<{ way?: string }> }) {
  const { slug } = await params;
  const { way } = await searchParams;
  const [c, { market }] = await Promise.all([claimOf(slug), visitor()]);
  // Whoever has not said who they are begins at the beginning.
  if (!c.mine) redirect(paths.claim(slug));
  const to = pageOfClaim(c);
  // A paper that is with us already can be replaced by a better photo.
  const licenseNext = to === "wait" && c.mine.step === "person_checks";
  if (to && !licenseNext) redirect(paths.claim(slug, to));
  return (
    <SitePage max={620}>
      <OtherWays claim={c} first={WAYS.find((x) => x === way) ?? null} city={market.name} visits={c.visits} />
    </SitePage>
  );
}
