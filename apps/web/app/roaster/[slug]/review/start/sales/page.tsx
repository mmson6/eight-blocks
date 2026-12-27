import { getStart, getTypedWeek } from "@eightblocks/contracts";
import { Stack } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import type { Metadata } from "next";
import { ShopPage } from "../../../../../../src/frames/shop";
import { StepsBar } from "../../../../../../src/numbers/steps-bar";
import { WeekForm } from "../../../../../../src/numbers/week-form";
import { paths } from "../../../../../../src/paths";
import { askForPage } from "../../../../../../src/server/api";
import { leads, only, type ShopParams, workFor } from "../../../../../../src/server/work";

export const metadata: Metadata = { title: "What you sold last week" };

/** One number for each place they sell at (Web 18.4). */
export default async function Page({ params }: ShopParams) {
  const { slug } = await params;
  const here = "review/start/sales";
  const work = await workFor(slug, here);
  only(leads(work));
  const [week, start] = await Promise.all([
    askForPage(getTypedWeek, { params: { shop: slug }, query: {} }, paths.shop(slug, here)),
    askForPage(getStart, { params: { shop: slug } }, paths.shop(slug, here)),
  ]);
  return (
    <ShopPage
      work={work}
      on="Review"
      back="review/start"
      title="What did you sell last week?"
      sub={`${w.weekName(week.from, week.until)}. A few numbers, rough is fine.`}
    >
      <Stack gap={[24, 32]}>
        {start.done ? null : <StepsBar step={3} />}
        <div style={{ maxWidth: 760 }}>
          <WeekForm shop={slug} week={week} first />
        </div>
      </Stack>
    </ShopPage>
  );
}
