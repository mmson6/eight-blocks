import { ButtonLink } from "@eightblocks/ui";
import type { Metadata } from "next";
import { ShopPage } from "../../../../../src/frames/shop";
import { paths } from "../../../../../src/paths";
import { shelfOf } from "../../../../../src/server/shelf";
import { leads, only, type ShopParams, workFor } from "../../../../../src/server/work";
import { NewCoffee } from "../../../../../src/shelf/new-coffee";

export const metadata: Metadata = { title: "Add a coffee" };

/** Four things are enough (Web 8.12). */
export default async function Page({ params }: ShopParams) {
  const { slug } = await params;
  const [work, shelf] = await Promise.all([workFor(slug, "coffees/new"), shelfOf(slug, "coffees/new")]);
  only(leads(work));
  return (
    <ShopPage
      work={work}
      on="Coffees"
      back="coffees"
      title="Add a coffee"
      sub={
        work.weType ? "Name, taste, price and size are enough." : "One minute. Or bring them all in at once."
      }
      actions={
        // What stands in their own store comes in only when they start it themselves.
        work.weType ? null : (
          <ButtonLink look="second" small to={paths.shop(slug, "coffees/import")}>
            Import
          </ButtonLink>
        )
      }
    >
      <NewCoffee shop={slug} days={shelf.days} coffees={shelf.coffees} readsLabels={shelf.readsLabels} />
    </ShopPage>
  );
}
