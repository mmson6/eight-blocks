import { listGoods } from "@eightblocks/contracts";
import type { Metadata } from "next";
import { ShopPage } from "../../../../../src/frames/shop";
import { paths } from "../../../../../src/paths";
import { askForPage } from "../../../../../src/server/api";
import { leads, only, type ShopParams, workFor } from "../../../../../src/server/work";
import { Goods } from "../../../../../src/shelf/goods";

export const metadata: Metadata = { title: "Mugs and other things" };

/** Shown to customers, sold at the counter (Web 8.22). */
export default async function Page({ params }: ShopParams) {
  const { slug } = await params;
  const work = await workFor(slug, "coffees/things");
  only(leads(work));
  const { goods, wouldSell } = await askForPage(
    listGoods,
    { params: { shop: slug } },
    paths.shop(slug, "coffees/things"),
  );
  return (
    <ShopPage
      work={work}
      on="Coffees"
      back="coffees"
      title="Mugs and other things"
      sub="Shown to customers, sold at your counter"
    >
      <Goods shop={slug} goods={goods} wouldSell={wouldSell} />
    </ShopPage>
  );
}
