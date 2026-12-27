"use client";

import { writeToUs } from "@eightblocks/contracts";
import { Button, Field, Stack, Text, TextArea } from "@eightblocks/ui";
import { useRouter } from "next/navigation";
import { type FormEvent, useState } from "react";
import { isEmail } from "../account/use-email-code";
import { askApi } from "../browser/api";
import { useCall, Wrong } from "../browser/use-call";

/** "Write to us" (Web 11.2). Whoever is signed in reads the answer on a page, everybody else in an email. */
export function WriteForm({ signedIn, to }: { readonly signedIn: boolean; readonly to: string }) {
  const [email, setEmail] = useState("");
  const [body, setBody] = useState("");
  const [done, setDone] = useState(false);
  const { busy, wrong, setWrong, run } = useCall();
  const router = useRouter();
  if (done) {
    return (
      <Text as="p" role="status">
        Thank you. We have it. The answer goes to {email.trim()}.
      </Text>
    );
  }
  const send = (event: FormEvent) => {
    event.preventDefault();
    if (!signedIn && !isEmail(email)) return setWrong("Type your email, like name@example.com.");
    if (body.trim() === "") return setWrong("Tell us how we can help.");
    void run(async () => {
      await askApi(writeToUs, { body: { body: body.trim(), email: signedIn ? null : email.trim() } });
      if (signedIn) router.push(to);
      else setDone(true);
    });
  };
  return (
    <form onSubmit={send} noValidate>
      <Stack gap={12}>
        {signedIn ? null : (
          <Field
            label="Email"
            type="email"
            inputMode="email"
            autoComplete="email"
            placeholder="you@example.com"
            value={email}
            onChange={(e) => {
              setEmail(e.target.value);
              setWrong("");
            }}
          />
        )}
        <TextArea
          label="How can we help?"
          rows={4}
          maxLength={4000}
          value={body}
          onChange={(e) => {
            setBody(e.target.value);
            setWrong("");
          }}
        />
        <Wrong>{wrong}</Wrong>
        <Button type="submit" full busy={busy}>
          Send
        </Button>
      </Stack>
    </form>
  );
}
