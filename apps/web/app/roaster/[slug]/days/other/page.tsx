import type { Metadata } from "next";
import { ShopPage } from "../../../../../src/frames/shop";
import { paths } from "../../../../../src/paths";
import { type Words, word } from "../../../../../src/server/order";
import { leads, only, type ShopParams, seesMoney, workFor } from "../../../../../src/server/work";
import { OtherDayForm } from "../../../../../src/setup/other-day-form";

export const metadata: Metadata = { title: "Other hours on one day" };

/** The power is out, or it is December 24: one day with other hours (roasters 8.16). */
export default async function Page({ params, searchParams }: ShopParams & { readonly searchParams: Words }) {
  const { slug } = await params;
  const work = await workFor(slug, "days/other");
  // The accountant has nothing to do with the door.
  only(work.role === "staff" || (seesMoney(work) && leads(work)));
  const wish = await word(searchParams, "day");
  const day = wish && /^\d{4}-\d\d-\d\d$/.test(wish) && wish >= work.today && leads(work) ? wish : work.today;
  return (
    <ShopPage
      work={work}
      on={leads(work) ? "Roast days" : "Today"}
      {...(leads(work) ? { back: "days" } : {})}
      title="Other hours on one day"
    >
      <OtherDayForm
        key={day}
        shop={slug}
        today={work.today}
        day={day}
        mayPlan={leads(work)}
        back={paths.shop(slug, leads(work) && !wish ? "days" : "")}
      />
    </ShopPage>
  );
}
