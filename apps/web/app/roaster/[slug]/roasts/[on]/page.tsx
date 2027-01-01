import { canBeRoasted } from "@eightblocks/core/live";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { ShopPage } from "../../../../../src/frames/shop";
import { paths } from "../../../../../src/paths";
import { type Words, word } from "../../../../../src/server/order";
import { type RoastParams, roastFor } from "../../../../../src/server/roast";
import { workFor } from "../../../../../src/server/work";
import { planSub, planTitle, RoastPlanPage } from "../../../../../src/work/roast-plan";

export const metadata: Metadata = { title: "Roast plan" };

/** One roast (Web 7.3, 7.5). An email may bring the answer along: all, some, or not today (5.79). */
export default async function Page({ params, searchParams }: RoastParams & { readonly searchParams: Words }) {
  const { slug, on } = await params;
  const [work, plan, asked] = await Promise.all([
    workFor(slug, `roasts/${on}`),
    roastFor(slug, on),
    word(searchParams, "do"),
  ]);
  const waits = canBeRoasted(plan.state);
  if (asked === "some" && waits) redirect(paths.shop(slug, `roasts/${on}/some`));
  if (asked === "move" && waits) redirect(paths.shop(slug, `roasts/${on}/move`));
  return (
    <ShopPage work={work} on="Roast plan" title={planTitle(plan, work.today)} sub={planSub(plan, work)}>
      <RoastPlanPage work={work} plan={plan} ask={asked === "all" && waits} />
    </ShopPage>
  );
}
