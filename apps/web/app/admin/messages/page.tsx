import { getLetter, listLetters } from "@eightblocks/contracts";
import { OnComputer, Split } from "@eightblocks/ui";
import type { Metadata } from "next";
import { OursPage } from "../../../src/frames/ours";
import { LetterPage } from "../../../src/ours/letter";
import { LetterList } from "../../../src/ours/letters";
import { openLetters } from "../../../src/ours/letters-words";
import { paths } from "../../../src/paths";
import { type Words, word } from "../../../src/server/order";
import { askOurs, ourMenu } from "../../../src/server/ours";

export const metadata: Metadata = { title: "Messages" };

/** Web 10.21. On a computer the letter that waits longest is open already. */
export default async function Page({ searchParams }: { readonly searchParams: Words }) {
  const isDone = (await word(searchParams, "done")) === "1";
  const here = paths.admin("messages", { done: isDone ? "1" : undefined });
  const [page, { answerHours }] = await Promise.all([
    askOurs(listLetters, { query: isDone ? { done: "1" } : {} }, here),
    ourMenu(),
  ]);
  const first = page.letters[0];
  const letter = first
    ? await askOurs(getLetter, { params: { kind: first.kind, id: first.id } }, here)
    : null;
  return (
    <OursPage on="Messages" title="Messages" sub={openLetters(page.open, answerHours)}>
      <Split
        width={560}
        gap={[32, 56]}
        side={
          letter ? (
            <OnComputer>
              <LetterPage key={letter.id} letter={letter} />
            </OnComputer>
          ) : null
        }
      >
        <LetterList page={page} isDone={isDone} chosen={undefined} />
      </Split>
    </OursPage>
  );
}
