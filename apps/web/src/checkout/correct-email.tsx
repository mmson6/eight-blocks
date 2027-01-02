"use client";

import { ApiError, receiptAgain } from "@eightblocks/contracts";
import { Button, Field, Sheet, Text } from "@eightblocks/ui";
import { isEmail } from "@eightblocks/words";
import { useRouter } from "next/navigation";
import { type FormEvent, useState } from "react";
import { askApi, wentWrong } from "../browser/api";

/** "The receipt went to dana@example.com. Not right? Correct it" (Web 2.7). */
export function CorrectEmail({
  id,
  email,
  mayCorrect,
}: {
  readonly id: string;
  readonly email: string;
  readonly mayCorrect: boolean;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState(email);
  const [wrong, setWrong] = useState("");
  const [busy, setBusy] = useState(false);

  async function send(event: FormEvent) {
    event.preventDefault();
    if (!isEmail(typed.trim())) {
      setWrong("Type your email, like name@example.com.");
      return;
    }
    setBusy(true);
    try {
      await askApi(receiptAgain, { params: { id }, body: { email: typed.trim() } });
      setOpen(false);
      router.refresh();
    } catch (error) {
      setWrong(
        error instanceof ApiError && error.code === "too_late"
          ? "It is more than half an hour ago. Please write to help@eightblocks.market."
          : wentWrong(error),
      );
    }
    setBusy(false);
  }

  return (
    <Text as="p" tone="muted" size={[17, 19]}>
      The receipt went to {email}.{" "}
      {mayCorrect ? (
        <button type="button" className="inline" onClick={() => setOpen(true)}>
          Not right? Correct it
        </button>
      ) : null}
      {open ? (
        <Sheet title="Where should the receipt go?" onClose={() => setOpen(false)}>
          <form onSubmit={send} noValidate className="stack" style={{ gap: 16 }}>
            <Field
              label="Email"
              type="email"
              name="email"
              autoComplete="email"
              value={typed}
              wrong={wrong}
              help="The link in the first email stops working."
              onChange={(e) => setTyped(e.target.value)}
            />
            <Button type="submit" full busy={busy}>
              Send it there
            </Button>
          </form>
        </Sheet>
      ) : null}
    </Text>
  );
}
