import * as w from "@eightblocks/words";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ShopPage } from "../../../../../src/frames/shop";
import { daysOf } from "../../../../../src/server/setup";
import { leads, only, workFor } from "../../../../../src/server/work";
import { DayForm } from "../../../../../src/setup/day-form";
import { weekdayFrom } from "../../../../../src/setup/day-words";

interface Props {
  readonly params: Promise<{ slug: string; day: string }>;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const weekday = weekdayFrom((await params).day);
  return { title: weekday === null ? "Roast days" : w.weekdayLong(weekday) };
}

/** One roast day of the week (Web 8.18). */
export default async function Page({ params }: Props) {
  const { slug, day } = await params;
  const weekday = weekdayFrom(day);
  if (weekday === null) notFound();
  const [work, days] = await Promise.all([workFor(slug, `days/${day}`), daysOf(slug, `days/${day}`)]);
  only(leads(work));
  const rhythm = days.days.find((d) => d.weekday === weekday) ?? null;
  return (
    <ShopPage
      work={work}
      on="Roast days"
      back="days"
      title={w.weekdayLong(weekday)}
      sub={rhythm ? undefined : "A new roast day"}
    >
      <DayForm
        shop={slug}
        today={work.today}
        days={days}
        rhythm={rhythm}
        weekday={weekday}
        startWith={days.days[0] ?? null}
      />
    </ShopPage>
  );
}
