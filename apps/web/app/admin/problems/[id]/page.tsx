import { getOurProblem } from "@eightblocks/contracts";
import type { Metadata } from "next";
import { OursPage } from "../../../../src/frames/ours";
import { ProblemPage, problemTitle } from "../../../../src/ours/problem";
import { paths } from "../../../../src/paths";
import { askOurs } from "../../../../src/server/ours";

export const metadata: Metadata = { title: "Decide one problem" };

/** Web 10.6 */
export default async function Page({ params }: { readonly params: Promise<{ readonly id: string }> }) {
  const { id } = await params;
  const problem = await askOurs(getOurProblem, { params: { id } }, paths.admin(`problems/${id}`));
  return (
    <OursPage on="Problems" title={problemTitle(problem)} back="problems">
      <ProblemPage problem={problem} />
    </OursPage>
  );
}
