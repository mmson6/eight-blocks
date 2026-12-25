import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { ClaimCode } from "../../../../src/claim/code-form";
import { SitePage } from "../../../../src/frames/site";
import { paths } from "../../../../src/paths";
import { type ClaimParams, claimOf, pageOfClaim } from "../../../../src/server/claim";

export const metadata: Metadata = { title: "We call your shop", robots: { index: false } };

/** Web 6.16 */
export default async function Page({ params }: ClaimParams) {
  const { slug } = await params;
  const c = await claimOf(slug);
  const to = pageOfClaim(c);
  if (to) redirect(paths.claim(slug, to));
  // Nobody has asked for a code yet.
  if (c.mine?.method !== "phone_code") redirect(paths.claim(slug));
  return (
    <SitePage max={560}>
      <ClaimCode claim={c} kind="phone" />
    </SitePage>
  );
}
