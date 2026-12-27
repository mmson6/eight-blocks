"use client";

import { deleteAnswer, type SavedAnswer, saveAnswer } from "@eightblocks/contracts";
import {
  Button,
  Facts,
  Field,
  Halves,
  Muted,
  P,
  Row,
  Sheet,
  SmallTitle,
  Stack,
  Table,
  TextArea,
} from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import { useRouter } from "next/navigation";
import { type FormEvent, useState } from "react";
import { askApi } from "../browser/api";
import { useCall, Wrong } from "../browser/use-call";

type Draft = Pick<SavedAnswer, "about" | "body"> & { readonly id: string | null };
const NEW: Draft = { id: null, about: "", body: "Hi {name}, " };

/** The first line somebody reads, without the greeting. */
const gist = (body: string): string => {
  const text = w.sentence(body.replace(/^Hi \{name\}[,.]?\s*/, "").replace(/\s+/g, " "));
  return text.length > 130 ? `${text.slice(0, 128).replace(/\s\S*$/, "")} …` : text;
};

/** Answers that are ready to send (Web 10.26). */
export function Answers({
  answers,
  answerHours,
}: {
  readonly answers: readonly SavedAnswer[];
  /** What our pages promise. */
  readonly answerHours: number;
}) {
  const [draft, setDraft] = useState<Draft | null>(null);
  const edit = (a: SavedAnswer) => (
    <Button key="e" look="second" small aria-label={`Edit: ${a.about}`} onClick={() => setDraft(a)}>
      Edit
    </Button>
  );
  return (
    <Stack gap={[28, 44]}>
      <Row between wrap gap={16} align="top">
        <P size={17} style={{ maxWidth: 720 }}>
          A few questions make up almost every message. The answer is ready, with the name, the order, and the
          date already in it. You read it, change a word, and send.
        </P>
        <Button look="second" small onClick={() => setDraft(NEW)}>
          New answer
        </Button>
      </Row>
      {answers.length === 0 ? (
        <Muted size={16}>No answer is ready yet.</Muted>
      ) : (
        <Table
          caption="Ready answers"
          columns={[
            { name: "When somebody writes", width: "27%" },
            { name: "We answer", width: "49%" },
            { name: "Used", width: "10%", right: true },
            { name: <span className="sr-only">Change it</span> },
          ]}
          rows={answers.map((a) => ({
            key: a.id,
            cells: [a.about, gist(a.body), a.used, edit(a)],
            phone: { title: a.about, sub: gist(a.body), action: edit(a) },
          }))}
        />
      )}
      <Halves>
        <Stack gap={8} as="section">
          <SmallTitle as="h2">Who answers, and when</SmallTitle>
          <Facts
            sentences
            rows={[
              ["Safety", "Your phone rings, always. No ready answer: call them"],
              ["Someone stands at a counter", "The roastery answers on its own screen"],
              ["Everything else", `Within ${w.workingHours(answerHours)}, as our pages promise`],
            ]}
          />
        </Stack>
        <Stack gap={8} as="section">
          <SmallTitle as="h2">What a computer may do</SmallTitle>
          <P>
            Sort messages, find the order, and fill in the date. It never decides about money here, and it
            never writes to a customer without one of us.
          </P>
        </Stack>
      </Halves>
      {draft ? <EditAnswer key={draft.id} draft={draft} onClose={() => setDraft(null)} /> : null}
    </Stack>
  );
}

function EditAnswer({ draft, onClose }: { readonly draft: Draft; readonly onClose: () => void }) {
  const router = useRouter();
  const [about, setAbout] = useState(draft.about);
  const [body, setBody] = useState(draft.body);
  const { busy, wrong, setWrong, run } = useCall();
  const done = () => {
    onClose();
    router.refresh();
  };
  const save = (event: FormEvent) => {
    event.preventDefault();
    if (about.trim().length < 2) return setWrong("What does somebody write when this fits?");
    if (body.trim().length < 2) return setWrong("The answer is empty.");
    const unknown = w.gapsIn(body).filter((g) => !(g.slice(1, -1) in w.ANSWER_FIELDS));
    if (unknown.length > 0)
      return setWrong(`We cannot fill in ${w.list(unknown)}. Use one from the list above.`);
    void run(
      async () => {
        await askApi(saveAnswer, { body: { id: draft.id, about, body } });
        done();
      },
      (error) => (error.details.why === "same_title" ? "There is an answer with this title already." : null),
    );
  };
  const remove = (id: string) =>
    run(async () => {
      await askApi(deleteAnswer, { params: { id } });
      done();
    });
  return (
    <Sheet title={draft.id ? "Change this answer" : "New answer"} onClose={onClose} width={640}>
      <form onSubmit={save} noValidate className="stack" style={{ gap: 20 }}>
        <Field
          label="When somebody writes"
          maxLength={120}
          value={about}
          onChange={(e) => setAbout(e.target.value)}
        />
        <TextArea
          label="We answer"
          rows={9}
          maxLength={4000}
          value={body}
          onChange={(e) => setBody(e.target.value)}
        />
        <Stack gap={4}>
          <Muted>We fill in what stands in braces:</Muted>
          <Muted size={14}>
            {Object.entries(w.ANSWER_FIELDS)
              .map(([field, what]) => `{${field}} ${what.charAt(0).toLowerCase()}${what.slice(1)}`)
              .join("; ")}
          </Muted>
        </Stack>
        <Wrong>{wrong}</Wrong>
        <Row gap={10} wrap>
          <Button type="submit" busy={busy}>
            Save
          </Button>
          <Button look="second" onClick={onClose}>
            Cancel
          </Button>
          {draft.id ? (
            <Button look="danger" busy={busy} onClick={() => draft.id && void remove(draft.id)}>
              Delete it
            </Button>
          ) : null}
        </Row>
      </form>
    </Sheet>
  );
}
