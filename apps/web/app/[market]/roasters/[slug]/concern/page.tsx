import { getRoaster } from "@eightblocks/contracts";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ConcernForm } from "../../../../../src/claim/concern-form";
import { SitePage } from "../../../../../src/frames/site";
import { paths } from "../../../../../src/paths";
import { askForPage } from "../../../../../src/server/api";
import { visitor } from "../../../../../src/server/visitor";

export const metadata: Metadata = { title: "Report a concern", robots: { index: false } };

/** Web 11.8. The law wants this next to every coffee, also by phone. */
export default async function Page({
  params,
}: {
  readonly params: Promise<{ market: string; slug: string }>;
}) {
  const { market, slug } = await params;
  const back = paths.roaster(market, slug);
  const [r, { me, company }] = await Promise.all([
    askForPage(getRoaster, { params: { shop: slug }, query: {} }, paths.concern(market, slug)),
    visitor(),
  ]);
  // A page of the directory that nobody sells on. What is wrong there goes to "Something on a page is wrong".
  if (r.id === null) notFound();
  return (
    <SitePage on="Roasters" back={back} max={620}>
      <ConcernForm roasteryId={r.id} name={r.name} back={back} phone={company.phone} signedIn={me !== null} />
    </SitePage>
  );
}
