import { listCities } from "@eightblocks/contracts";
import type { Metadata } from "next";
import { SitePage } from "../../src/frames/site";
import { paths } from "../../src/paths";
import { CityPicker } from "../../src/place/city-picker";
import { ask } from "../../src/server/api";
import { visitor } from "../../src/server/visitor";

export const metadata: Metadata = {
  title: "Choose your city",
  description:
    "The cities where you can order fresh coffee from roasters near you, and those that open soon.",
  alternates: { canonical: paths.cities },
};

/** "Where are you?" (Web 12.11). With one city it is a short page, and nothing leads to it. */
export default async function Page() {
  const [{ cities }, { market, me }] = await Promise.all([ask(listCities, { query: {} }), visitor()]);
  return (
    <SitePage max={620}>
      <CityPicker cities={cities} now={market.slug} email={me?.email ?? null} />
    </SitePage>
  );
}
