import { listOurShops, ShopsShown } from "@eightblocks/contracts";
import { Stack } from "@eightblocks/ui";
import type { Metadata } from "next";
import { OursPage } from "../../../src/frames/ours";
import { ShopTable, ShopTabs } from "../../../src/ours/shops/list";
import { paths } from "../../../src/paths";
import { type Words, word } from "../../../src/server/order";
import { askOurs } from "../../../src/server/ours";

export const metadata: Metadata = { title: "Roasteries" };

/** Web 10.7 */
export default async function Page({ searchParams }: { readonly searchParams: Words }) {
  const wish = await word(searchParams, "show");
  const show = ShopsShown.catch("all").parse(wish ?? "all");
  const page = await askOurs(listOurShops, { query: { show } }, paths.admin("roasteries", { show: wish }));
  return (
    <OursPage
      on="Roasteries"
      title="Roasteries"
      sub="On time: ready or shipped by the promised date, last 30 days"
    >
      <Stack gap={20}>
        <ShopTabs on={show} counts={page.counts} />
        <ShopTable page={page} />
      </Stack>
    </OursPage>
  );
}
