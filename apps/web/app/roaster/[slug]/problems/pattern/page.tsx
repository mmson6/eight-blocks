import { getQuality } from "@eightblocks/contracts";
import type { Metadata } from "next";
import { ShopPage } from "../../../../../src/frames/shop";
import { paths } from "../../../../../src/paths";
import { askForPage } from "../../../../../src/server/api";
import { type ShopParams, workFor } from "../../../../../src/server/work";
import { PatternPage, patternTitle } from "../../../../../src/work/problems";

export const metadata: Metadata = { title: "What the pattern says" };

export default async function Page({ params }: ShopParams) {
  const { slug } = await params;
  const [work, quality] = await Promise.all([
    workFor(slug, "problems/pattern"),
    askForPage(getQuality, { params: { shop: slug } }, paths.shop(slug, "problems/pattern")),
  ]);
  return (
    <ShopPage
      work={work}
      on="Problems"
      back="problems"
      title={patternTitle(quality)}
      sub="Six months, all places you sell"
    >
      <PatternPage work={work} quality={quality} />
    </ShopPage>
  );
}
