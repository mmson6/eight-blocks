"use client";

import type { ApiError } from "@eightblocks/contracts";
import { Button, Field, P, Row, Select, Sheet, TextArea } from "@eightblocks/ui";
import { type FormEvent, type ReactNode, useState } from "react";
import { useCall, Wrong } from "../browser/use-call";

/**
 * A step of ours that nobody does without a reason: what happens, one line that says why, and the button. The reason goes
 * into the log, or to somebody who reads it, and `label` says which.
 */
export function AskWhy({
  title,
  text,
  label = "Why",
  help = "One line for the log. Customers never see it.",
  long,
  button,
  danger,
  onClose,
  check,
  send,
  says,
  ready,
  children,
}: {
  readonly title: string;
  readonly text: ReactNode;
  readonly label?: string;
  readonly help?: string;
  /** More than one line, because somebody else reads it. */
  readonly long?: boolean;
  readonly button: string;
  readonly danger?: boolean;
  readonly onClose: () => void;
  /** What is missing in the other fields, in one sentence. */
  readonly check?: () => string | null;
  /** `key`: for a call that must happen once. */
  readonly send: (because: string, key: string) => Promise<void>;
  readonly says?: (error: ApiError) => string | null;
  /** What it often is, and the words for it. One of us picks one and changes it. */
  readonly ready?: readonly { readonly when: string; readonly text: string }[];
  /** Other fields, above the reason. */
  readonly children?: ReactNode;
}) {
  const [because, setBecause] = useState("");
  const { busy, wrong, setWrong, run } = useCall();
  const submit = (event: FormEvent) => {
    event.preventDefault();
    const missing = check?.() ?? null;
    if (missing) return setWrong(missing);
    if (because.trim().length < 3) return setWrong(long ? "Write what they read." : "Say why, in one line.");
    void run(async (key) => {
      await send(because.trim(), key);
      onClose();
    }, says);
  };
  const field = {
    label,
    help,
    value: because,
    onChange: (e: { readonly target: { readonly value: string } }) => setBecause(e.target.value),
  };
  return (
    <Sheet title={title} onClose={onClose}>
      <form onSubmit={submit} noValidate className="stack" style={{ gap: 20 }}>
        <P>{text}</P>
        {children}
        {ready ? (
          <Select
            label="What is it?"
            value={String(ready.findIndex((r) => r.text === because))}
            onChange={(e) => setBecause(ready[Number(e.target.value)]?.text ?? "")}
            options={[
              { value: "-1", label: "Something else" },
              ...ready.map((r, i) => ({ value: String(i), label: r.when })),
            ]}
          />
        ) : null}
        {long ? <TextArea {...field} rows={4} maxLength={1000} /> : <Field {...field} maxLength={500} />}
        <Wrong>{wrong}</Wrong>
        <Row gap={10} wrap>
          <Button type="submit" look={danger ? "danger" : "main"} busy={busy}>
            {button}
          </Button>
          <Button look="second" onClick={onClose}>
            Cancel
          </Button>
        </Row>
      </form>
    </Sheet>
  );
}
