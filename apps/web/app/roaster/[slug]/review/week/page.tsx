import { getTypedWeek } from "@eightblocks/contracts";
import { Inline, Muted, Panel, SmallTitle, Split, Stack } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import type { Metadata } from "next";
import { ShopPage } from "../../../../../src/frames/shop";
import { WeekForm } from "../../../../../src/numbers/week-form";
import { paths } from "../../../../../src/paths";
import { askForPage } from "../../../../../src/server/api";
import { leads, only, workFor } from "../../../../../src/server/work";

export const metadata: Metadata = { title: "The numbers of a week" };

/** Monday, two minutes (Web 18.8). An older week can still be typed, too. */
export default async function Page({
  params,
  searchParams,
}: {
  readonly params: Promise<{ slug: string }>;
  readonly searchParams: Promise<{ week?: string }>;
}) {
  const { slug } = await params;
  const { week: asked } = await searchParams;
  const work = await workFor(slug, "review/week");
  only(leads(work));
  const week = await askForPage(
    getTypedWeek,
    { params: { shop: slug }, query: asked && /^\d{4}-\d\d-\d\d$/.test(asked) ? { week: asked } : {} },
    paths.shop(slug, "review/week", { week: asked }),
  );
  const name = w.weekName(week.from, week.until);
  return (
    <ShopPage
      work={work}
      on="Review"
      back="review"
      title={week.isLast ? "Last week, in a few numbers" : `${name}, in a few numbers`}
      sub={week.isLast ? `${name}. Eight Blocks is already in.` : "Eight Blocks is already in."}
    >
      <Split
        width={340}
        gap={[32, 56]}
        side={
          <Stack gap={16}>
            <Panel>
              <Stack gap={8}>
                <SmallTitle>With the file you see more</SmallTitle>
                <Muted>
                  Days, hours, and each coffee.{" "}
                  <Inline to={paths.shop(slug, "review/sources")}>One number, or the file?</Inline>
                </Muted>
              </Stack>
            </Panel>
            <Panel>
              <Stack gap={8}>
                <SmallTitle>We check for slips</SmallTitle>
                <Muted>If a number is twice or half of what is usual, we ask once before we save it.</Muted>
              </Stack>
            </Panel>
            <Panel>
              <Stack gap={8}>
                <SmallTitle>Why we ask on Monday</SmallTitle>
                <Muted>
                  A week you look at on Monday can still be changed on Tuesday. A year you look at in April
                  cannot.
                </Muted>
              </Stack>
            </Panel>
          </Stack>
        }
      >
        <WeekForm key={week.from} shop={slug} week={week} first={false} />
      </Split>
    </ShopPage>
  );
}
