"use client";

import { answerStep, type NumbersStep } from "@eightblocks/contracts";
import { ButtonLink } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { askApi } from "../browser/api";
import { useCall, Wrong } from "../browser/use-call";
import { paths } from "../paths";
import { Todo, Todos } from "./todo";

/** "Three things for this week", each with its button and a quiet answer that can be taken back (Web 15.1). */
export function StepList({
  shop,
  today,
  steps,
  answered,
  mayAnswer,
  mayOpen = true,
}: {
  readonly shop: string;
  readonly today: string;
  readonly steps: readonly NumbersStep[];
  readonly answered: readonly NumbersStep[];
  readonly mayAnswer: boolean;
  /** Somebody who sees only the review reads what is to do, without buttons to pages that stay closed for them. */
  readonly mayOpen?: boolean;
}) {
  const router = useRouter();
  const { busy, wrong, run } = useCall();
  const [pressed, setPressed] = useState("");
  const answer = (s: NumbersStep, as: "done" | "not_now" | null) => {
    setPressed(`${s.kind} ${s.about}`);
    void run(async () => {
      await askApi(answerStep, { params: { shop }, body: { kind: s.kind, about: s.about, answer: as } });
      router.refresh();
    });
  };
  const all = [...answered.map((s) => ({ s, said: true })), ...steps.map((s) => ({ s, said: false }))];
  if (all.length === 0) return null;
  const number = steps.length === 1 ? "One thing" : `${w.sentence(w.numberWord(steps.length))} things`;
  return (
    <Todos
      title={steps.length === 0 ? "Nothing more for this week" : `${number} for this week`}
      note={
        mayAnswer
          ? "“Not now” keeps a thing away for four weeks. A thing with a date only goes when it is done."
          : null
      }
    >
      {all.map(({ s, said }) => {
        const key = `${s.kind} ${s.about}`;
        const words = w.stepWords(s, today);
        const isBusy = busy && pressed === key;
        return said ? (
          <Todo key={key} title={words.after[0]} text={words.after[1]}>
            {mayAnswer ? (
              <button
                type="button"
                className="quiet-answer"
                aria-label={`Undo: ${words.after[0]}`}
                aria-busy={isBusy || undefined}
                onClick={() => answer(s, null)}
              >
                Undo
              </button>
            ) : null}
          </Todo>
        ) : (
          <Todo key={key} title={words.title} text={words.text}>
            {mayOpen ? (
              <ButtonLink
                look="second"
                small
                to={`${paths.shop(shop)}${words.to}`}
                label={`${words.button}: ${words.title}`}
              >
                {words.button}
              </ButtonLink>
            ) : null}
            {mayAnswer ? (
              <button
                type="button"
                className="quiet-answer"
                aria-label={`${words.quiet}: ${words.title}`}
                aria-busy={isBusy || undefined}
                onClick={() => answer(s, words.answer)}
              >
                {words.quiet}
              </button>
            ) : null}
          </Todo>
        );
      })}
      {wrong ? (
        <li>
          <Wrong>{wrong}</Wrong>
        </li>
      ) : null}
    </Todos>
  );
}
