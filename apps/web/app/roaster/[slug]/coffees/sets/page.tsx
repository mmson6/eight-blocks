import type { Metadata } from "next";
import { ShopPage } from "../../../../../src/frames/shop";
import { shelfOf } from "../../../../../src/server/shelf";
import { leads, only, type ShopParams, workFor } from "../../../../../src/server/work";
import { SetForm } from "../../../../../src/shelf/set-form";

export const metadata: Metadata = { title: "Make a coffee set" };

/** Two or three coffees, one price (Web 8.21). */
export default async function Page({ params }: ShopParams) {
  const { slug } = await params;
  const [work, shelf] = await Promise.all([workFor(slug, "coffees/sets"), shelfOf(slug, "coffees/sets")]);
  only(leads(work));
  return (
    <ShopPage
      work={work}
      on="Coffees"
      back="coffees"
      title="Make a coffee set"
      sub="Two or three of your coffees, one price"
    >
      <SetForm shop={slug} coffees={shelf.coffees} set={null} />
    </ShopPage>
  );
}
