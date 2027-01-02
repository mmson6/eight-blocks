import { listBoxes } from "@eightblocks/contracts";
import { waitsForLabel } from "@eightblocks/core/live";
import { ButtonLink, P, Stack } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import type { Metadata } from "next";
import { ShopPage } from "../../../../src/frames/shop";
import { paths } from "../../../../src/paths";
import { askForPage } from "../../../../src/server/api";
import { type ShopParams, workFor } from "../../../../src/server/work";
import { LabelsPage } from "../../../../src/work/labels";

export const metadata: Metadata = { title: "Shipping labels" };

/** Labels for everything that leaves today (Web 7.12). */
export default async function Page({ params }: ShopParams) {
  const { slug } = await params;
  const [work, page] = await Promise.all([
    workFor(slug, "labels"),
    askForPage(listBoxes, { params: { shop: slug } }, paths.shop(slug, "labels")),
  ]);
  // One that USPS still makes stands on both pages.
  const open = page.boxes.filter((b) => waitsForLabel(b.state));
  const printed = page.boxes.length - open.length;
  const days = [...new Set(open.flatMap((b) => (b.roastedOn ? [b.roastedOn] : [])))].sort();
  return (
    <ShopPage
      work={work}
      on="Today"
      back=""
      title="Ship today"
      sub={
        open.length > 0
          ? `${w.count(open.length, "box", "boxes")}${days.length > 0 ? `, roasted ${w.list(days.map((d) => w.monthDay(d)))}` : ""}`
          : undefined
      }
      actions={
        printed > 0 || page.labelsWaitSince !== null ? (
          <ButtonLink look="second" small to={paths.shop(slug, "labels/printed")}>
            {printed > 0 ? `${w.count(printed, "label")} printed` : "Labels that are being made"}
          </ButtonLink>
        ) : null
      }
    >
      {open.length > 0 ? (
        <LabelsPage
          shop={slug}
          today={work.today}
          boxes={open}
          sizes={page.sizes}
          collect={page.collect}
          mail={page.mail}
          weighThem={page.weighThem}
          labelsWait={page.labelsWaitSince !== null}
        />
      ) : (
        <Stack gap={18} className="narrow-tool">
          <P>
            {printed > 0
              ? "Every box has its label. They leave this page when USPS scans them."
              : "No box waits for a label. When a roast is done, its boxes stand here."}
          </P>
          <div>
            <ButtonLink look="second" to={paths.shop(slug)}>
              Back to today
            </ButtonLink>
          </div>
        </Stack>
      )}
    </ShopPage>
  );
}
