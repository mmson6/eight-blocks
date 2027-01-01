import { givenFrom, SECOND_LOOK_DAYS } from "@eightblocks/core/live";
import { Muted, Panel, SmallTitle, Split, Stack } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { ShopPage } from "../../../../../../src/frames/shop";
import { paths } from "../../../../../../src/paths";
import { type ProblemParams, problemFor } from "../../../../../../src/server/shop-problem";
import { only, workFor } from "../../../../../../src/server/work";
import { DisagreeForm } from "../../../../../../src/work/disagree-form";
import { kindWords } from "../../../../../../src/work/problem-words";

export const metadata: Metadata = { title: "Disagree with a decision" };

/** The other side of the story (Web 7.15). */
export default async function Page({ params }: ProblemParams) {
  const { slug, id } = await params;
  const [work, problem] = await Promise.all([
    workFor(slug, `problems/${id}/disagree`),
    problemFor(slug, id, "disagree"),
  ]);
  only(work.can.manager);
  if (!problem.disagreeBy) redirect(paths.shop(slug, `problems/${id}`));
  const first = w.firstName(problem.name);
  const bag = givenFrom(problem.state) === "new_bag";
  return (
    <ShopPage
      work={work}
      on="Problems"
      back={`problems/${id}`}
      title="Disagree with a decision"
      sub={problem.number}
    >
      <Split
        width={320}
        gap={[28, 64]}
        side={
          <Panel>
            <Stack gap={8}>
              <SmallTitle as="h2">What happens next</SmallTitle>
              <Muted as="p" size={16}>
                A person reads both sides again within {SECOND_LOOK_DAYS} working days. If you are right, the
                money goes back in the next payout. {first} keeps the {bag ? "new bag" : "money"} either way.
              </Muted>
            </Stack>
          </Panel>
        }
      >
        <Stack gap={24}>
          <Panel>
            <Stack gap={4}>
              <strong>
                {bag
                  ? `We send ${w.shortName(problem.name)} a new bag`
                  : `We gave ${w.shortName(problem.name)} ${problem.refundCents ? w.usd(problem.refundCents) : "the money"} back`}
              </strong>
              <Muted as="p" size={16}>
                Reason: {kindWords(problem.kind).toLowerCase()}. This counts as a roastery mistake, so{" "}
                {bag ? "the bag" : "it"}
                {problem.labelCents ? ` and its ${w.usd(problem.labelCents)} label` : ""} comes out of your
                {problem.paidOn ? ` ${w.monthDay(problem.paidOn)}` : " next"} payout.
              </Muted>
            </Stack>
          </Panel>
          <DisagreeForm shop={slug} id={id} />
        </Stack>
      </Split>
    </ShopPage>
  );
}
