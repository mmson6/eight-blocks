import { getOurStop } from "@eightblocks/contracts";
import * as w from "@eightblocks/words";
import type { Metadata } from "next";
import { OursPage } from "../../../../../src/frames/ours";
import { StopPage } from "../../../../../src/ours/stop";
import { paths } from "../../../../../src/paths";
import { askOurs } from "../../../../../src/server/ours";

export const metadata: Metadata = { title: "Stop a batch" };

/** Web 10.25 */
export default async function Page({ params }: { readonly params: Promise<{ readonly id: string }> }) {
  const { id } = await params;
  const stop = await askOurs(getOurStop, { params: { id } }, paths.admin(`problems/batch/${id}`));
  const title = stop.reopenedAt
    ? "It was a mistake"
    : stop.closed
      ? "Closed"
      : stop.kind === "safety"
        ? "A batch that nobody should drink"
        : "A batch that is not right";
  return (
    <OursPage
      on="Problems"
      title={title}
      sub={`${stop.coffee}, roasted ${w.day(stop.roastedOn, stop.today)} by ${w.shortShop(stop.shop.name)}`}
      back="problems"
    >
      <StopPage stop={stop} />
    </OursPage>
  );
}
