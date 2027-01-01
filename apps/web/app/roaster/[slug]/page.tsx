import { getPageOfShop, getPulse, getToday } from "@eightblocks/contracts";
import { hasEnded, isNotOpenYet } from "@eightblocks/core/live";
import * as w from "@eightblocks/words";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { ShopPage, ShopState } from "../../../src/frames/shop";
import { paths } from "../../../src/paths";
import { askForPage } from "../../../src/server/api";
import { type ShopParams, workFor } from "../../../src/server/work";
import { FreePage } from "../../../src/setup/free-page";
import { AtCounter } from "../../../src/work/at-counter";
import { NewOrders } from "../../../src/work/new-orders";
import { FirstDay, OtherHours, PauseButton, TodayPage } from "../../../src/work/today";

export const metadata: Metadata = { title: "Today" };

/** The day of a shop (Web 7.1, 7.2, 7.23). Whoever has no day here starts with what they have. */
export default async function Page({ params }: ShopParams) {
  const { slug } = await params;
  const work = await workFor(slug);
  if (!work.can.staff) redirect(paths.shop(slug, "review"));
  if (work.state.is === "setting_up" && work.can.manager) redirect(paths.shop(slug, "open"));
  if (isNotOpenYet(work.state)) {
    const page = await askForPage(getPageOfShop, { params: { shop: slug } }, paths.shop(slug));
    return (
      <ShopPage
        work={work}
        on="Your page"
        title="Your page is live"
        sub={
          page.confirmedOn
            ? `Confirmed by you on ${w.monthDay(page.confirmedOn, work.today)}. Free, for as long as you like.`
            : "Free, for as long as you like."
        }
      >
        <FreePage
          shop={slug}
          market={work.market.slug}
          page={page}
          today={work.today}
          leads={work.can.manager}
        />
      </ShopPage>
    );
  }
  const [today, pulse] = await Promise.all([
    askForPage(getToday, { params: { shop: slug } }, paths.shop(slug)),
    askForPage(getPulse, { params: { shop: slug }, body: {} }, paths.shop(slug)),
  ]);
  // Whoever never had an order and leaves again needs no first steps.
  const isFirstDay = today.fresh && !hasEnded(work.state);
  const title = w.longDay(work.today).replace(/, (\w{3})\w* /, ", $1 ");
  return (
    <ShopPage
      work={work}
      on="Today"
      title={title}
      actions={
        isFirstDay ? (
          <ShopState work={work} />
        ) : (
          <>
            <OtherHours work={work} />
            <PauseButton work={work} />
          </>
        )
      }
    >
      <NewOrders newest={today.newest} sound={today.sound} />
      <AtCounter shop={slug} first={pulse} needsCode={today.needsCode} timeZone={work.timeZone} />
      {isFirstDay ? (
        <FirstDay work={work} today={today} />
      ) : (
        <TodayPage work={work} today={today} above={pulse.toSetAside.map((b) => b.number)} />
      )}
    </ShopPage>
  );
}
