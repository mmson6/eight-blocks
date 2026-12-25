import { getToday } from "@hereabouts/contracts";
import * as w from "@hereabouts/words";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { ShopPage, ShopState } from "../../../src/frames/shop";
import { paths } from "../../../src/paths";
import { askForPage } from "../../../src/server/api";
import { type ShopParams, workFor } from "../../../src/server/work";
import { NewOrders } from "../../../src/work/new-orders";
import { FirstDay, PauseButton, TodayPage } from "../../../src/work/today";

export const metadata: Metadata = { title: "Today" };

/** The day of a shop (Web 7.1, 7.2, 7.23). Whoever has no day here starts with what they have. */
export default async function Page({ params }: ShopParams) {
  const { slug } = await params;
  const work = await workFor(slug);
  if (work.role === "accountant") redirect(paths.shop(slug, "review"));
  if (work.status === "page_only" || work.status === "onboarding") {
    redirect(
      paths.shop(slug, work.role === "staff" ? "page" : work.status === "onboarding" ? "open" : "page"),
    );
  }
  const today = await askForPage(getToday, { params: { shop: slug } }, paths.shop(slug));
  const title = w.longDay(work.today).replace(/, (\w{3})\w* /, ", $1 ");
  return (
    <ShopPage
      work={work}
      on="Today"
      title={title}
      actions={today.fresh ? <ShopState work={work} /> : <PauseButton work={work} />}
    >
      <NewOrders newest={today.newest} sound={today.sound} />
      {today.fresh ? <FirstDay work={work} today={today} /> : <TodayPage work={work} today={today} />}
    </ShopPage>
  );
}
