import { listBoxes } from "@eightblocks/contracts";
import { needsLabel } from "@eightblocks/core/live";
import * as w from "@eightblocks/words";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { ShopPage } from "../../../../../src/frames/shop";
import { paths } from "../../../../../src/paths";
import { askForPage } from "../../../../../src/server/api";
import { type Words, word } from "../../../../../src/server/order";
import { type ShopParams, workFor } from "../../../../../src/server/work";
import { LabelsPrinted } from "../../../../../src/work/labels";
import { whoPaidFor } from "../../../../../src/work/line-words";

export const metadata: Metadata = { title: "Labels printed" };

/** What was printed and still stands in the shop (Web 7.19). */
export default async function Page({ params, searchParams }: ShopParams & { readonly searchParams: Words }) {
  const { slug } = await params;
  const [work, page, now, collect] = await Promise.all([
    workFor(slug, "labels/printed"),
    askForPage(listBoxes, { params: { shop: slug } }, paths.shop(slug, "labels/printed")),
    word(searchParams, "now"),
    word(searchParams, "collect"),
  ]);
  const boxes = page.boxes.filter((b) => !needsLabel(b.state));
  if (boxes.length === 0) redirect(paths.shop(slug, "labels"));
  const waits = boxes.some((b) => b.state.is === "is_made");
  return (
    <ShopPage
      work={work}
      on="Today"
      back="labels"
      // USPS makes them a moment later, and the page looks again once they are there.
      title={`${w.count(boxes.length, "label")}${waits ? "" : " printed"}`}
      sub={whoPaidFor(boxes)}
    >
      <LabelsPrinted
        shop={slug}
        today={work.today}
        timeZone={work.timeZone}
        first={boxes}
        firstCollect={page.collect}
        printNow={now === "1"}
        collectNow={collect === "1"}
      />
    </ShopPage>
  );
}
