import type { Metadata } from "next";
import { ShopPage } from "../../../../../../src/frames/shop";
import { type CoffeeParams, coffeeFor } from "../../../../../../src/server/shelf";
import { leads, only, workFor } from "../../../../../../src/server/work";
import { CoffeePhotos } from "../../../../../../src/shelf/photos-page";

export const metadata: Metadata = { title: "Photos" };

export default async function Page({ params }: CoffeeParams) {
  const { slug, id } = await params;
  const [work, coffee] = await Promise.all([
    workFor(slug, `coffees/${id}/photos`),
    coffeeFor(slug, id, "photos"),
  ]);
  only(leads(work));
  return (
    <ShopPage work={work} on="Coffees" back={`coffees/${id}`} title={`Photos of ${coffee.name}`}>
      <CoffeePhotos shop={slug} coffee={coffee} />
    </ShopPage>
  );
}
