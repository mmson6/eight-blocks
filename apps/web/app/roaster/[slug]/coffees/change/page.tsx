import type { Metadata } from "next";
import { ShopPage } from "../../../../../src/frames/shop";
import { type Words, word } from "../../../../../src/server/order";
import { shelfOf } from "../../../../../src/server/shelf";
import { leads, only, type ShopParams, workFor } from "../../../../../src/server/work";
import { ChangeMany } from "../../../../../src/shelf/many";

export const metadata: Metadata = { title: "Change several coffees" };

/** One change for several coffees (Web 8.16). */
export default async function Page({ params, searchParams }: ShopParams & { readonly searchParams: Words }) {
  const { slug } = await params;
  const ids = (await word(searchParams, "ids"))?.split(",") ?? [];
  const [work, shelf] = await Promise.all([workFor(slug, "coffees/change"), shelfOf(slug, "coffees/change")]);
  only(leads(work));
  const coffees = shelf.coffees.filter((c) => c.status !== "archived");
  return (
    <ShopPage
      work={work}
      on="Coffees"
      back="coffees"
      title="Change several coffees"
      sub="You see what happens before it happens"
    >
      <ChangeMany
        shop={slug}
        coffees={coffees}
        days={shelf.days}
        first={ids.filter((id) => coffees.some((c) => c.id === id))}
      />
    </ShopPage>
  );
}
