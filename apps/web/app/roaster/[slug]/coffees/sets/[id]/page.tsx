import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { ShopPage } from "../../../../../../src/frames/shop";
import { paths } from "../../../../../../src/paths";
import { type CoffeeParams, coffeeFor, shelfOf } from "../../../../../../src/server/shelf";
import { leads, only, workFor } from "../../../../../../src/server/work";
import { SetForm } from "../../../../../../src/shelf/set-form";
import { standOf } from "../../../../../../src/shelf/shelf-words";
import { CoffeeActions } from "../../../../../../src/shelf/state-forms";

export const metadata: Metadata = { title: "A coffee set" };

export default async function Page({ params }: CoffeeParams) {
  const { slug, id } = await params;
  const [work, set, shelf] = await Promise.all([
    workFor(slug, `coffees/sets/${id}`),
    coffeeFor(slug, id),
    shelfOf(slug, `coffees/sets/${id}`),
  ]);
  only(leads(work));
  if (set.kind !== "set") redirect(paths.shop(slug, `coffees/${id}`));
  return (
    <ShopPage
      work={work}
      on="Coffees"
      back="coffees"
      title={set.name}
      sub={standOf(set).words}
      actions={<CoffeeActions shop={slug} coffee={set} />}
    >
      <SetForm shop={slug} coffees={shelf.coffees} set={set} />
    </ShopPage>
  );
}
