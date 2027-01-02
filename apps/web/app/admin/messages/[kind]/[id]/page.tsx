import { getLetter, listLetters } from "@eightblocks/contracts";
import { OnComputer, Split } from "@eightblocks/ui";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { OursPage } from "../../../../../src/frames/ours";
import { LetterPage } from "../../../../../src/ours/letter";
import { LetterList } from "../../../../../src/ours/letters";
import { openLetters } from "../../../../../src/ours/letters-words";
import { paths } from "../../../../../src/paths";
import { askOurs, ourMenu } from "../../../../../src/server/ours";

export const metadata: Metadata = { title: "Message" };

export default async function Page({
  params,
}: {
  readonly params: Promise<{ readonly kind: string; readonly id: string }>;
}) {
  const { kind, id } = await params;
  if (kind !== "talk" && kind !== "listing" && kind !== "concern") notFound();
  const here = paths.admin(`messages/${kind}/${id}`);
  const letter = await askOurs(getLetter, { params: { kind, id } }, here);
  const isDone = letter.state.is !== "open";
  const [page, { answerHours }] = await Promise.all([
    askOurs(listLetters, { query: isDone ? { done: "1" } : {} }, here),
    ourMenu(),
  ]);
  return (
    <OursPage on="Messages" title="Messages" sub={openLetters(page.open, answerHours)} back="messages">
      <Split width={560} gap={[32, 56]} sideFirst side={<LetterPage key={id} letter={letter} />}>
        <OnComputer>
          <LetterList page={page} isDone={isDone} chosen={id} />
        </OnComputer>
      </Split>
    </OursPage>
  );
}
