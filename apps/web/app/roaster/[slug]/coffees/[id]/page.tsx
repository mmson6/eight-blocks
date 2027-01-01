import { isNotOpenYet } from "@eightblocks/core/live";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { ShopPage } from "../../../../../src/frames/shop";
import { paths } from "../../../../../src/paths";
import { type CoffeeParams, coffeeFor } from "../../../../../src/server/shelf";
import { only, workFor } from "../../../../../src/server/work";
import { CoffeeForm } from "../../../../../src/shelf/coffee-form";
import { CoffeeActions } from "../../../../../src/shelf/state-forms";

export async function generateMetadata({ params }: CoffeeParams): Promise<Metadata> {
  const { slug, id } = await params;
  return { title: (await coffeeFor(slug, id)).name };
}

/** Everything about one coffee (Web 8.2, with the sheets 8.14 and 8.17). */
export default async function Page({
  params,
  searchParams,
}: CoffeeParams & { readonly searchParams: Promise<{ until?: string }> }) {
  const { slug, id } = await params;
  const { until } = await searchParams;
  const [work, coffee] = await Promise.all([workFor(slug, `coffees/${id}`), coffeeFor(slug, id)]);
  only(work.can.manager);
  if (coffee.kind === "set") redirect(paths.shop(slug, `coffees/sets/${id}`));
  return (
    <ShopPage
      work={work}
      on="Coffees"
      back="coffees"
      title={coffee.name}
      actions={<CoffeeActions shop={slug} coffee={coffee} />}
    >
      <CoffeeForm
        shop={slug}
        market={work.market.slug}
        isOpen={!isNotOpenYet(work.state) && work.state.is !== "closed"}
        today={work.today}
        timeZone={work.timeZone}
        coffee={coffee}
        ends={until && /^\d{4}-\d\d-\d\d$/.test(until) ? until : undefined}
      />
    </ShopPage>
  );
}
