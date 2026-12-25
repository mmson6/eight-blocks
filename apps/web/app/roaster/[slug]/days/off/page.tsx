import type { Metadata } from "next";
import { ShopPage } from "../../../../../src/frames/shop";
import { leads, only, type ShopParams, workFor } from "../../../../../src/server/work";
import { DaysOffForm } from "../../../../../src/setup/days-off-form";

export const metadata: Metadata = { title: "Add days off" };

export default async function Page({ params }: ShopParams) {
  const { slug } = await params;
  const work = await workFor(slug, "days/off");
  only(leads(work));
  return (
    <ShopPage work={work} on="Roast days" back="days" title="Add days off">
      <DaysOffForm shop={slug} today={work.today} />
    </ShopPage>
  );
}
