import type { Metadata } from "next";
import { ShopPage } from "../../../../src/frames/shop";
import { type Words, word } from "../../../../src/server/order";
import { daysOf } from "../../../../src/server/setup";
import { leads, only, type ShopParams, workFor } from "../../../../src/server/work";
import { RoastDays } from "../../../../src/setup/days-page";

export const metadata: Metadata = { title: "Roast days" };

/** The week of the shop, days off, and what customers read (Web 8.6). */
export default async function Page({ params, searchParams }: ShopParams & { readonly searchParams: Words }) {
  const { slug } = await params;
  const names = async (key: string) =>
    ((await word(searchParams, key)) ?? "").split("; ").filter(Boolean).slice(0, 20);
  const [work, days] = await Promise.all([workFor(slug, "days"), daysOf(slug)]);
  only(leads(work));
  return (
    <ShopPage work={work} on="Roast days" title="Roast days">
      <RoastDays work={work} days={days} offPage={await names("off")} onSale={await names("on")} />
    </ShopPage>
  );
}
