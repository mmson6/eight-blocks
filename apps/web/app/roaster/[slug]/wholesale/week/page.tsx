import { getWholesaleWeek } from "@eightblocks/contracts";
import * as w from "@eightblocks/words";
import type { Metadata } from "next";
import { ShopPage } from "../../../../../src/frames/shop";
import { paths } from "../../../../../src/paths";
import { askForPage } from "../../../../../src/server/api";
import { type Words, word } from "../../../../../src/server/order";
import { type ShopParams, workFor } from "../../../../../src/server/work";
import { WholesaleTabs } from "../../../../../src/wholesale/tabs";
import { Week } from "../../../../../src/wholesale/week";

export const metadata: Metadata = { title: "Regular orders" };

/** What cafés and offices get out of the roasts of one week (Web 13.6). */
export default async function Page({ params, searchParams }: ShopParams & { readonly searchParams: Words }) {
  const { slug } = await params;
  const wish = await word(searchParams, "from");
  const from = wish && /^\d{4}-\d{2}-\d{2}$/.test(wish) ? wish : undefined;
  const here = paths.shop(slug, "wholesale/week", { from });
  const work = await workFor(slug, "wholesale/week");
  const week = await askForPage(getWholesaleWeek, { params: { shop: slug }, query: { from } }, here);
  return (
    <ShopPage
      work={work}
      on="Wholesale"
      {...(work.role === "staff" ? {} : { back: "wholesale" })}
      title="Regular orders"
      sub={`Week of ${w.monthDayYear(week.monday)}`}
    >
      <WholesaleTabs work={work} on="week" />
      <Week work={work} week={week} />
    </ShopPage>
  );
}
