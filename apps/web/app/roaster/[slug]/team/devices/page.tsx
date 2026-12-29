import { listShopDevices } from "@eightblocks/contracts";
import type { Metadata } from "next";
import { ShopPage } from "../../../../../src/frames/shop";
import { paths } from "../../../../../src/paths";
import { askForPage } from "../../../../../src/server/api";
import { leads, only, type ShopParams, workFor } from "../../../../../src/server/work";
import { Devices } from "../../../../../src/team/devices";

export const metadata: Metadata = { title: "Tablets and phones of the shop" };

/** What belongs to the shop and rings at its counter (roasters 8.10). */
export default async function Page({ params }: ShopParams) {
  const { slug } = await params;
  const work = await workFor(slug, "team/devices");
  only(leads(work));
  const { now, devices } = await askForPage(
    listShopDevices,
    { params: { shop: slug } },
    paths.shop(slug, "team/devices"),
  );
  return (
    <ShopPage
      work={work}
      on={work.role === "owner" ? "Team" : "Alerts"}
      back="team"
      title="Tablets and phones of the shop"
    >
      <Devices shop={slug} devices={devices} now={now} today={work.today} timeZone={work.timeZone} />
    </ShopPage>
  );
}
