import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Prove } from "../../../src/claim/prove";
import { Taken } from "../../../src/claim/taken";
import { SitePage } from "../../../src/frames/site";
import { paths } from "../../../src/paths";
import { type ClaimParams, claimOf, pageOfClaim } from "../../../src/server/claim";
import { visitor } from "../../../src/server/visitor";

export async function generateMetadata({ params }: ClaimParams): Promise<Metadata> {
  const { listing } = await claimOf((await params).slug);
  return { title: `Is ${listing.name} yours?`, robots: { index: false } };
}

/** Prove it, or ask whoever has the page already (Web 6.4, 6.14). */
export default async function Page({
  params,
  searchParams,
}: ClaimParams & { readonly searchParams: Promise<{ again?: string }> }) {
  const { slug } = await params;
  const { again } = await searchParams;
  const [c, { me }] = await Promise.all([claimOf(slug), visitor()]);
  const to = pageOfClaim(c);
  // "Try again" after a no begins here once more.
  if (to && !(again && c.mine?.step === "refused")) redirect(paths.claim(slug, to));
  const who = me && { name: me.name ?? "", email: me.email };
  return (
    <SitePage max={680}>{c.owner ? <Taken claim={c} me={who} /> : <Prove claim={c} me={who} />}</SitePage>
  );
}
