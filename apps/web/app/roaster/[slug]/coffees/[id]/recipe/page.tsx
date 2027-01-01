import { BrewMethod } from "@eightblocks/contracts";
import type { Metadata } from "next";
import { ShopPage } from "../../../../../../src/frames/shop";
import { type Words, word } from "../../../../../../src/server/order";
import { type CoffeeParams, coffeeFor, shelfOf } from "../../../../../../src/server/shelf";
import { only, workFor } from "../../../../../../src/server/work";
import { RecipeForm } from "../../../../../../src/shelf/recipe-form";

export const metadata: Metadata = { title: "A brew recipe" };

export default async function Page({
  params,
  searchParams,
}: CoffeeParams & { readonly searchParams: Words }) {
  const { slug, id } = await params;
  const wish = BrewMethod.safeParse(await word(searchParams, "with")).data;
  const [work, coffee, shelf] = await Promise.all([
    workFor(slug, `coffees/${id}/recipe`),
    coffeeFor(slug, id, "recipe"),
    shelfOf(slug, `coffees/${id}/recipe`),
  ]);
  only(work.can.manager);
  const others = shelf.coffees.filter(
    (c) => c.id !== id && c.kind === "coffee" && c.state.is !== "archived",
  ).length;
  const used = new Set(coffee.recipes.map((r) => r.method));
  const first = wish ?? BrewMethod.options.find((m) => !used.has(m)) ?? "v60";
  return (
    <ShopPage
      work={work}
      on="Coffees"
      back={`coffees/${id}`}
      title={`How you brew ${coffee.name}`}
      sub="Your way, step by step, with the clock in front"
    >
      <RecipeForm
        shop={slug}
        coffee={id}
        name={coffee.name}
        level={others > 0 ? coffee.roastLevel : null}
        recipes={coffee.recipes}
        first={first}
      />
    </ShopPage>
  );
}
