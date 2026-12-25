import type { Metadata } from "next";
import { ShopPage } from "../../../../../src/frames/shop";
import { daysOf } from "../../../../../src/server/setup";
import { leads, only, type ShopParams, workFor } from "../../../../../src/server/work";
import { DayForm } from "../../../../../src/setup/day-form";

export const metadata: Metadata = { title: "One extra roast" };

/** A roast on a day of its own: before a holiday, or because the week was too short (Web 8.18, "Only once"). */
export default async function Page({ params }: ShopParams) {
  const { slug } = await params;
  const [work, days] = await Promise.all([workFor(slug, "days/extra"), daysOf(slug, "days/extra")]);
  only(leads(work));
  return (
    <ShopPage
      work={work}
      on="Roast days"
      back="days"
      title="One extra roast"
      sub="On a day of its own. Your week stays as it is."
    >
      <DayForm
        shop={slug}
        today={work.today}
        days={days}
        rhythm={null}
        weekday={0}
        once
        startWith={days.days[0] ?? null}
      />
    </ShopPage>
  );
}
