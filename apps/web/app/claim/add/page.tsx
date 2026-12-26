import type { Metadata } from "next";
import { AddRoastery } from "../../../src/claim/add-form";
import { SitePage } from "../../../src/frames/site";
import { openCity } from "../../../src/server/visitor";

export const metadata: Metadata = { title: "Add your roastery" };

/** Web 6.13 */
export default async function Page() {
  const { me, market } = await openCity();
  return (
    <SitePage max={620}>
      <AddRoastery market={market.slug} me={me && { name: me.name ?? "", email: me.email }} />
    </SitePage>
  );
}
