"use client";

import { answerShopQuestion } from "@eightblocks/contracts";
import { Button, Choices, Stack, TextArea } from "@eightblocks/ui";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { askApi } from "../browser/api";
import { useCall, Wrong } from "../browser/use-call";

type Answer = "mixed_up" | "still_here" | "was_here";

export function AnswerQuestion({
  shop,
  id,
  first,
  picked,
  nextRoast,
  chosen,
}: {
  readonly shop: string;
  readonly id: string;
  readonly first: string;
  /** Somebody had pressed "Handed over". */
  readonly picked: boolean;
  readonly nextRoast: string | null;
  readonly chosen: string | undefined;
}) {
  const router = useRouter();
  const [answer, setAnswer] = useState<Answer | null>(
    chosen === "mixed_up" || chosen === "still_here" || chosen === "was_here" ? chosen : null,
  );
  const [note, setNote] = useState("");
  const { busy, wrong, setWrong, run } = useCall();
  const send = () => {
    if (!answer) return setWrong("Choose one of the three.");
    if (answer === "was_here" && note.trim().length < 3) return setWrong("Tell us what you remember.");
    void run(
      async () => {
        await askApi(answerShopQuestion, {
          params: { shop, id },
          body: { answer, note: note.trim() || null },
        });
        router.refresh();
        window.scrollTo({ top: 0 });
      },
      (error) => (error.code === "too_late" ? "This is answered already. Load the page again." : null),
    );
  };
  return (
    <Stack gap={24}>
      <Choices
        name="answer"
        legend="What happened?"
        hideLegend
        value={answer}
        onChange={(v) => {
          setAnswer(v);
          setWrong("");
        }}
        options={[
          {
            value: "mixed_up",
            title: "We mixed them up",
            detail: `A new bag${nextRoast ? ` from the ${nextRoast} roast` : ""}. It costs you the beans and the bag`,
          },
          {
            value: "still_here",
            title: "The bag is still here",
            detail: `We tell ${first} that it is at the counter. It costs nothing`,
          },
          {
            value: "was_here",
            title: picked ? `It was ${first}, I remember` : `${first} has it already, I remember`,
            detail: `Tell us what you remember. A person here decides, and asks ${first} again`,
          },
        ]}
      />
      <TextArea
        label={answer === "was_here" ? "What do you remember?" : "Anything to add?"}
        optional={answer !== "was_here"}
        rows={2}
        maxLength={1000}
        value={note}
        onChange={(e) => setNote(e.target.value)}
      />
      <Wrong>{wrong}</Wrong>
      <div>
        <Button full="phone" busy={busy} onClick={send}>
          Send
        </Button>
      </div>
    </Stack>
  );
}
