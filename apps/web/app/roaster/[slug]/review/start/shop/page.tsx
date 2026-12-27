import { getShopCosts, getStart } from "@eightblocks/contracts";
import { Stack } from "@eightblocks/ui";
import type { Metadata } from "next";
import { ShopPage } from "../../../../../../src/frames/shop";
import { ShopCostsForm } from "../../../../../../src/numbers/shop-costs-form";
import { StepsBar } from "../../../../../../src/numbers/steps-bar";
import { paths } from "../../../../../../src/paths";
import { askForPage } from "../../../../../../src/server/api";
import { leads, only, type ShopParams, workFor } from "../../../../../../src/server/work";

export const metadata: Metadata = { title: "What the shop costs" };

/** What runs every day, open or closed (Web 18.3). */
export default async function Page({ params }: ShopParams) {
  const { slug } = await params;
  const here = "review/start/shop";
  const work = await workFor(slug, here);
  only(leads(work));
  const [p, start] = await Promise.all([
    askForPage(getShopCosts, { params: { shop: slug } }, paths.shop(slug, here)),
    askForPage(getStart, { params: { shop: slug } }, paths.shop(slug, here)),
  ]);
  return (
    <ShopPage
      work={work}
      on="Review"
      back="review/start"
      title="What does the shop cost, even on a slow day?"
      sub="Guess where you have to. A rough number today beats an exact one in June."
    >
      <Stack gap={[24, 32]}>
        {start.done ? null : <StepsBar step={2} />}
        <ShopCostsForm
          shop={slug}
          page={p}
          first={!start.done}
          next={paths.shop(slug, start.done ? "costs/regular" : "review/start/sales")}
        />
      </Stack>
    </ShopPage>
  );
}
