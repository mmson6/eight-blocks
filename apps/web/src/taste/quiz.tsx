"use client";

import { saveTaste, type TasteAnswers } from "@eightblocks/contracts";
import { Button, Choices, Progress, Row, Stack, Text, ToolTitle } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { askApi } from "../browser/api";
import { useCall, Wrong } from "../browser/use-call";
import { paths } from "../paths";
import { answersInAddress, saysSomething } from "./answers";

const choices = (all: Readonly<Record<string, readonly [title: string, detail: string]>>) =>
  Object.entries(all).map(([value, [title, detail]]) => ({ value, title, detail }));
const QUESTIONS = [
  { of: "brew", ask: "How do you make coffee?", options: choices(w.BREW_WAYS) },
  { of: "family", ask: "What do you like in a cup?", options: choices(w.TASTE_ANSWERS) },
  { of: "bagLastsDays", ask: "How long does a bag last you?", options: choices(w.BAG_LASTS) },
] as const;

/** One of three questions (Web 12.3). "Skip" works on each of them. */
export function Quiz({
  step,
  answers,
  signedIn,
  coffees,
}: {
  readonly step: 1 | 2 | 3;
  readonly answers: TasteAnswers;
  readonly signedIn: boolean;
  /** Where somebody goes who answered nothing. */
  readonly coffees: string;
}) {
  const router = useRouter();
  const question = QUESTIONS[step - 1] ?? QUESTIONS[0];
  const before = answers[question.of];
  const [picked, setPicked] = useState<string | null>(before === null ? null : String(before));
  const { busy, wrong, setWrong, run } = useCall();
  const goOn = (value: string | null) =>
    run(async () => {
      const all = {
        ...answers,
        [question.of]: question.of === "bagLastsDays" && value ? Number(value) : value,
      } as TasteAnswers;
      if (step < 3) {
        router.push(paths.taste({ ...answersInAddress(all), q: String(step + 1) }));
        return;
      }
      if (signedIn) await askApi(saveTaste, { body: all });
      router.push(!saysSomething(all) ? coffees : paths.tasteResult(signedIn ? {} : answersInAddress(all)));
      router.refresh();
    });
  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        if (picked === null) setWrong("Pick one, or skip it.");
        else void goOn(picked);
      }}
    >
      <Stack gap={24}>
        <Stack gap={12}>
          <Row between>
            <Text tone="muted">Question {step} of 3</Text>
            <button type="button" className="link" onClick={() => void goOn(null)}>
              Skip
            </button>
          </Row>
          <Progress share={step / 3} label={`Question ${step} of 3`} />
          <ToolTitle>{question.ask}</ToolTitle>
        </Stack>
        <Choices
          name={question.of}
          legend={question.ask}
          hideLegend
          value={picked}
          onChange={(v) => {
            setPicked(v);
            setWrong("");
          }}
          options={question.options}
        />
        <Wrong>{wrong}</Wrong>
        <Button type="submit" full busy={busy}>
          {step < 3 ? "Next" : "Show me coffee"}
        </Button>
      </Stack>
    </form>
  );
}

/** Somebody answered first and signed in afterwards. */
export function KeepAnswers({ answers }: { readonly answers: TasteAnswers }) {
  const router = useRouter();
  const { busy, wrong, run } = useCall();
  return (
    <Stack gap={8}>
      <Button
        full
        busy={busy}
        onClick={() =>
          void run(async () => {
            await askApi(saveTaste, { body: answers });
            router.replace(paths.tasteResult());
            router.refresh();
          })
        }
      >
        Remember this
      </Button>
      <Wrong>{wrong}</Wrong>
    </Stack>
  );
}
