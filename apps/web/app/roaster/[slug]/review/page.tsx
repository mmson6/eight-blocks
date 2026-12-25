import { getSharedWeek, getWeek, listReaders } from "@hereabouts/contracts";
import { ButtonLink, IconButton, Inline, Muted, Note, Stack } from "@hereabouts/ui";
import * as w from "@hereabouts/words";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { ShopPage } from "../../../../src/frames/shop";
import { BeforeFirst } from "../../../../src/numbers/before-first";
import { Share } from "../../../../src/numbers/share";
import { WeekView, weekWithYear } from "../../../../src/numbers/week-view";
import { paths } from "../../../../src/paths";
import { askForPage } from "../../../../src/server/api";
import { leads, only, seesMoney, workFor } from "../../../../src/server/work";

export const metadata: Metadata = { title: "Review" };

/** The Monday review: what was kept, where the money went, what to do (Web 15.1, 15.12, 18.10, 18.11). */
export default async function Page({
  params,
  searchParams,
}: {
  readonly params: Promise<{ slug: string }>;
  readonly searchParams: Promise<{ week?: string }>;
}) {
  const { slug } = await params;
  const { week } = await searchParams;
  const work = await workFor(slug, "review");
  only(seesMoney(work) || work.seesReview);
  const here = paths.shop(slug, "review", { week });

  if (!seesMoney(work)) {
    const { page, prepared } = await askForPage(getSharedWeek, { params: { shop: slug } }, here);
    return (
      <ShopPage
        work={work}
        on="Review"
        title={page?.title ?? "The review comes on Monday"}
        sub={page ? weekWithYear(page.from, page.until) : "Every Monday morning, when all numbers are in."}
      >
        {page ? (
          <Stack gap={[36, 56]}>
            <WeekView p={page} shop={slug} today={work.today} sees="review_only" />
            {prepared ? <Muted>As it stood on {w.day(prepared, work.today)}.</Muted> : null}
          </Stack>
        ) : null}
      </ShopPage>
    );
  }

  const isDay = week !== undefined && /^\d{4}-\d\d-\d\d$/.test(week);
  const { start, page: p } = await askForPage(
    getWeek,
    { params: { shop: slug }, query: isDay ? { week } : {} },
    here,
  );
  if (!start.started && leads(work)) redirect(paths.shop(slug, "review/start"));
  if (!p) {
    return (
      <ShopPage work={work} on="Review" tab="review" title="Your first review comes on Monday">
        <BeforeFirst shop={slug} today={work.today} start={start} changes={leads(work)} />
      </ShopPage>
    );
  }
  const people = leads(work) ? (await askForPage(listReaders, { params: { shop: slug } }, here)).people : [];
  const turn = (to: string | null, label: string, icon: "back" | "next") => (
    <IconButton
      icon={icon}
      label={label}
      look="round"
      disabled={to === null}
      {...(to === null ? {} : { to: paths.shop(slug, "review", { week: to }) })}
    />
  );
  return (
    <ShopPage
      work={work}
      on="Review"
      tab="review"
      title={p.title}
      sub={`${weekWithYear(p.from, p.until)}${p.complete ? "" : ", not complete"}`}
      actions={
        <>
          {turn(p.older, "The week before", "back")}
          {turn(p.newer, "The week after", "next")}
          {people.length > 0 ? <Share shop={slug} what="week" of={p.from} people={people} /> : null}
        </>
      }
    >
      <Stack gap={[36, 56]}>
        {!start.done && leads(work) ? (
          <Note title="Your set-up is not finished">
            <span>
              {start.beans ? "" : "Some coffees have no price of green yet. "}
              {start.shop
                ? ""
                : "We do not know what the shop costs, so this is what your bags left, before rent and wages."}
            </span>
            <span>
              <ButtonLink look="second" small to={paths.shop(slug, "review/start")}>
                Go on with it
              </ButtonLink>
            </span>
          </Note>
        ) : null}
        {p.isLast && p.weeksSoFar < 4 ? (
          <BeforeFirst
            shop={slug}
            today={work.today}
            start={start}
            changes={leads(work)}
            weeks={p.weeksSoFar}
            short
          />
        ) : null}
        <WeekView p={p} shop={slug} today={work.today} sees={leads(work) ? "changes" : "reads"} />
        {leads(work) ? (
          <Muted>
            From{" "}
            {p.about ? "your files, your orders here, and typed numbers" : "your files and your orders here"}.{" "}
            <Inline to={paths.shop(slug, "review/sources")}>Where your numbers come from</Inline>
          </Muted>
        ) : null}
      </Stack>
    </ShopPage>
  );
}
