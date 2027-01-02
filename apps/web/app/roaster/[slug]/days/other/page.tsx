import type { Metadata } from "next";
import { ShopPage } from "../../../../../src/frames/shop";
import { paths } from "../../../../../src/paths";
import { type Words, word } from "../../../../../src/server/order";
import { only, type ShopParams, workFor } from "../../../../../src/server/work";
import { OtherDayForm } from "../../../../../src/setup/other-day-form";

export const metadata: Metadata = { title: "Other hours on one day" };

/** The power is out, or it is December 24: one day with other hours (roasters 8.16). */
export default async function Page({ params, searchParams }: ShopParams & { readonly searchParams: Words }) {
  const { slug } = await params;
  const work = await workFor(slug, "days/other");
  // The accountant has nothing to do with the door.
  only(work.can.staff);
  const wish = await word(searchParams, "day");
  const day =
    wish && /^\d{4}-\d\d-\d\d$/.test(wish) && wish >= work.today && work.can.manager ? wish : work.today;
  return (
    <ShopPage
      work={work}
      on={work.can.manager ? "Roast days" : "Today"}
      {...(work.can.manager ? { back: "days" } : {})}
      title="Other hours on one day"
    >
      <OtherDayForm
        key={day}
        shop={slug}
        today={work.today}
        day={day}
        mayPlan={work.can.manager}
        back={paths.shop(slug, work.can.manager && !wish ? "days" : "")}
      />
    </ShopPage>
  );
}
