import type { Letter, Letters } from "@eightblocks/contracts";
import { ButtonLink, Muted, Row, Stack } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import Link from "next/link";
import { paths } from "../paths";

export const letterPath = (l: Pick<Letter, "kind" | "id">): string =>
  paths.admin(`messages/${l.kind}/${l.id}`);

/** "EB-1042, waiting 35 min", "About their page, waiting 2 hours" */
function underLetter(l: Letter, now: Date): string {
  const about = { talk: l.number, listing: "about their page", concern: "a concern about the shop" }[l.kind];
  const waits = l.answerBy
    ? new Date(l.answerBy) < now
      ? `waiting ${w.howLong(l.at, now)}, that is too long`
      : `waiting ${w.howLong(l.at, now)}`
    : null;
  return w.sentence([about, waits ?? (l.status === "open" ? null : "answered")].filter(Boolean).join(", "));
}

/** What people wrote, the one that waits longest first (Web 10.21). */
export const LetterList = ({
  page,
  chosen,
  isDone,
}: {
  readonly page: Letters;
  readonly chosen?: string | undefined;
  readonly isDone: boolean;
}) => {
  const now = new Date(page.now);
  return (
    <Stack gap={16}>
      <Row gap={10} wrap as="nav" aria-label="Which messages">
        <ButtonLink look={isDone ? "chip" : "chosen"} small to={paths.admin("messages")}>
          Open{page.open > 0 ? ` · ${page.open}` : ""}
        </ButtonLink>
        <ButtonLink look={isDone ? "chosen" : "chip"} small to={paths.admin("messages", { done: "1" })}>
          Answered
        </ButtonLink>
        <ButtonLink look="chip" small to={paths.admin("messages/answers")}>
          Answers, ready to send
        </ButtonLink>
      </Row>
      {page.letters.length === 0 ? (
        <Muted as="p" size={16}>
          {isDone ? "Nothing answered yet." : "Nobody waits for an answer."}
        </Muted>
      ) : (
        <ul className="letters" aria-label="Messages">
          {page.letters.map((l) => (
            <li key={`${l.kind}:${l.id}`}>
              <Link href={letterPath(l)} aria-current={l.id === chosen ? "page" : undefined}>
                <strong>{l.name || "No name"}</strong>
                <span className="letters__line">{l.says || "Nothing written"}</span>
                <Muted size={14}>{underLetter(l, now)}</Muted>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Stack>
  );
};
