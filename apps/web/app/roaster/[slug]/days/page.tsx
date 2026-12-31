import { listOtherDays } from "@eightblocks/contracts";
import type { Metadata } from "next";
import { ShopPage } from "../../../../src/frames/shop";
import { paths } from "../../../../src/paths";
import { askForPage } from "../../../../src/server/api";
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
  // A shop that we type in at its counter has no customers yet who could stand at a closed door.
  const others = work.weType
    ? null
    : await askForPage(listOtherDays, { params: { shop: slug } }, paths.shop(slug, "days"));
  return (
    <ShopPage work={work} on="Roast days" title="Roast days">
      <RoastDays
        work={work}
        days={days}
        others={others}
        offPage={await names("off")}
        onSale={await names("on")}
      />
    </ShopPage>
  );
}
