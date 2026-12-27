import { getWhatIf } from "@eightblocks/contracts";
import type { Metadata } from "next";
import { ShopPage } from "../../../../../src/frames/shop";
import { Nothing } from "../../../../../src/numbers/nothing";
import { WhatIf } from "../../../../../src/numbers/what-if";
import { paths } from "../../../../../src/paths";
import { askForPage } from "../../../../../src/server/api";
import { leads, only, type ShopParams, seesMoney, workFor } from "../../../../../src/server/work";

export const metadata: Metadata = { title: "What if?" };

/** What if a bag cost a dollar more? (Web 16.12) */
export default async function Page({ params }: ShopParams) {
  const { slug } = await params;
  const work = await workFor(slug, "ahead/what-if");
  only(seesMoney(work));
  const { base, now } = await askForPage(
    getWhatIf,
    { params: { shop: slug } },
    paths.shop(slug, "ahead/what-if"),
  );
  return (
    <ShopPage
      work={work}
      on="Plan ahead"
      tab="ahead/what-if"
      title="What if?"
      sub={
        base
          ? "Move a slider. Nothing here changes your shop. It uses the average of your last 8 weeks."
          : undefined
      }
    >
      {base ? (
        <WhatIf shop={slug} base={base} now={now} changes={leads(work)} />
      ) : (
        <Nothing
          shop={slug}
          text="Here you move the price, the number of bags, the price of green, or the rent, and see at once what you would keep. It needs one whole week of your numbers to start from."
        />
      )}
    </ShopPage>
  );
}
