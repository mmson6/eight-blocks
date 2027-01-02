"use client";

import { type AnswerOf, type getShopStop, tickStopStep } from "@eightblocks/contracts";
import { Button, Check, Icon, Row, Sheet, Stack, TextArea, Title } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { askApi } from "../browser/api";
import { useCall, Wrong } from "../browser/use-call";

type Stop = AnswerOf<typeof getShopStop>;
type Step = Stop["steps"][number]["step"];
const NAMES: Readonly<Record<Step, { readonly title: string; readonly text: string }>> = {
  shelf: { title: "Take the bags off the shelf", text: "Here they are off sale already" },
  cafes: { title: "Call the cafés", text: "They pour it all day" },
  own_website: { title: "Write to the people from your website", text: "The text is ready to copy" },
  counter_sign: { title: "Put the sign on the door for two weeks", text: "One page, ready to print" },
  written_down: { title: "Write down what happened", text: "So you find it next time" },
};

/** What is left after a batch was stopped (Web 14.4). Each tick says who did it and when. */
export function StopSteps({
  shop,
  stop,
  today,
  timeZone,
  name,
}: {
  readonly shop: string;
  readonly stop: Stop;
  readonly today: string;
  readonly timeZone: string;
  /** The shop, as it stands on the sign. */
  readonly name: string;
}) {
  const router = useRouter();
  const [copied, setCopied] = useState(false);
  const [writing, setWriting] = useState(false);
  const [note, setNote] = useState("");
  const { busy, wrong, run } = useCall();
  // A tick stands at once. If the server says no, it goes away again.
  const [ticked, setTicked] = useState<Readonly<Partial<Record<Step, boolean>>>>({});
  const tick = (step: Step, done: boolean, text?: string) => {
    setTicked({ ...ticked, [step]: done });
    return run(
      async () => {
        await askApi(tickStopStep, {
          params: { shop, id: stop.id, step },
          body: { done, ...(text ? { note: text } : {}) },
        });
        setWriting(false);
        router.refresh();
      },
      () => {
        setTicked({ ...ticked, [step]: !done });
        return null;
      },
    );
  };
  // A sign on the door does not wait for our email.
  const text = stop.message ?? (stop.reason ? w.stopDraft(stop.reason, w.shortShop(name)) : "");
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(w.stopSays(stop.kind, text).join("\n\n"));
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };
  return (
    <>
      <Stack gap={[8, 12]} as="section">
        <Title>Still to do</Title>
        <div className="checks">
          {stop.steps.map((s) => (
            <Check
              key={s.step}
              checked={ticked[s.step] ?? s.done}
              disabled={busy}
              onChange={() =>
                s.step === "written_down" && !s.done ? setWriting(true) : void tick(s.step, !s.done)
              }
              sub={
                s.done && s.at
                  ? [s.by, w.dayAndTime(s.at, timeZone, today), s.note].filter(Boolean).join(", ")
                  : NAMES[s.step].text
              }
            >
              {NAMES[s.step].title}
            </Check>
          ))}
        </div>
        <Wrong>{wrong}</Wrong>
        <Row gap={12} wrap>
          <Button look="second" small onClick={copy}>
            {copied ? "Copied" : "Copy the text"}
          </Button>
          <Button look="second" small onClick={() => window.print()}>
            <Icon name="print" size={18} />
            Print the sign
          </Button>
        </Row>
        {writing ? (
          <Sheet title="What happened?" onClose={() => setWriting(false)}>
            <TextArea
              label="In a few words"
              rows={4}
              maxLength={1000}
              placeholder="The second batch ran two minutes too long. Lost 21%, usual is 18%."
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
            <Button
              full
              busy={busy}
              disabled={note.trim().length < 3}
              onClick={() => tick("written_down", true, note.trim())}
            >
              Save
            </Button>
          </Sheet>
        ) : null}
      </Stack>
      <div className="door-sign" aria-hidden="true">
        <p>{name}</p>
        <h2>
          {stop.coffee}, roasted {w.monthDayYear(stop.roastedOn)}
        </h2>
        {w.stopSays(stop.kind, text).map((line) => (
          <p key={line}>{line}</p>
        ))}
        <p>Please bring the bag, or just tell us at the counter.</p>
      </div>
    </>
  );
}
