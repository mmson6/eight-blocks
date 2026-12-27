"use client";

import { type Order, type Report, wasItAllRight } from "@eightblocks/contracts";
import { Button, Field, IconButton, Muted, Stack, Text, ToolTitle } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { askApi } from "../browser/api";
import { useCall, Wrong } from "../browser/use-call";
import { paths } from "../paths";

/** "Did we get it right?", one week after a problem was solved (Web 5.67). */
export function RightForm({
  order: o,
  report: r,
  answer,
}: {
  readonly order: Order;
  readonly report: Report;
  /** Tapped in the email already. */
  readonly answer: "yes" | "no" | null;
}) {
  const router = useRouter();
  const [right, setRight] = useState(answer);
  const [note, setNote] = useState("");
  const { busy, wrong, setWrong, run } = useCall();
  const send = () =>
    run(
      async () => {
        await askApi(wasItAllRight, {
          params: { number: o.number },
          body: { yes: right === "yes", report: r.id, note: note.trim() || null },
        });
        router.push(
          right === "no"
            ? paths.order(o.number, "talk")
            : o.askAbout
              ? paths.order(o.number, "again", { item: o.askAbout })
              : paths.order(o.number),
        );
        router.refresh();
      },
      (error) =>
        error.code === "too_late" ? "One of us is on it already. Your order page has the talk." : null,
    );
  return (
    <div className="again-page">
      <Stack gap={22}>
        <div className="row row--between">
          <Muted size={14}>One week later</Muted>
          <IconButton icon="x" label="Close" to={paths.order(o.number)} />
        </div>
        <Stack gap={6}>
          <ToolTitle>Did we get it right?</ToolTitle>
          <Text tone="muted">{`You told us about ${o.number}: ${w.problemInText(r.kind)}.`}</Text>
        </Stack>
        <div className="again-page__two">
          <Button
            look={right === "yes" ? "chosen" : "second"}
            aria-pressed={right === "yes"}
            onClick={() => setRight("yes")}
          >
            Yes
          </Button>
          <Button
            look={right === "no" ? "chosen" : "second"}
            aria-pressed={right === "no"}
            onClick={() => setRight("no")}
          >
            Not really
          </Button>
        </div>
        {right === "no" ? (
          <Field
            label="What is still not right?"
            name="note"
            optional
            value={note}
            maxLength={2000}
            onChange={(e) => setNote(e.target.value)}
          />
        ) : null}
        <Wrong>{wrong}</Wrong>
        <Button
          full
          busy={busy}
          onClick={() => (right ? send() : setWrong("Yes or not really? One tap is enough."))}
        >
          Send
        </Button>
        <Muted size={14} as="p">
          A person reads every “not really”, and answers within {w.workingHours(o.promises.answerHours)}.
        </Muted>
      </Stack>
    </div>
  );
}
