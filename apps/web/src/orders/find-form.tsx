"use client";

import { findOrder } from "@eightblocks/contracts";
import { FIND_LINK_HOURS } from "@eightblocks/core/live";
import { Button, ButtonLink, Field, P, Stack, TextLink, ToolTitle } from "@eightblocks/ui";
import { isEmail } from "@eightblocks/words";
import { type FormEvent, useState } from "react";
import { askApi } from "../browser/api";
import { useCall } from "../browser/use-call";
import { paths } from "../paths";

/** Without an account: an email with a link (Web 3.17, 3.27, 3.28). */
export function FindOrder({ old }: { readonly old: boolean }) {
  const [email, setEmail] = useState("");
  const [step, setStep] = useState<"old" | "ask" | "sent">(old ? "old" : "ask");
  const { busy, wrong, setWrong, run } = useCall();
  const send = () => {
    const to = email.trim();
    if (!isEmail(to)) return setWrong("Type your email, like name@example.com.");
    void run(async () => {
      await askApi(findOrder, { body: { email: to } });
      setStep("sent");
    });
  };
  if (step === "old") {
    return (
      <Stack gap={24}>
        <Stack gap={10}>
          <ToolTitle>This link has run out</ToolTitle>
          <P size={17}>
            Links to an order work for a while, so nobody can use an old email. Get a new one, or sign in.
          </P>
        </Stack>
        <Stack gap={12}>
          <Button full onClick={() => setStep("ask")}>
            Email me a new link
          </Button>
          <ButtonLink to={paths.signIn(paths.orders)} look="second" full>
            Sign in
          </ButtonLink>
        </Stack>
      </Stack>
    );
  }
  if (step === "sent") {
    return (
      <Stack gap={24}>
        <Stack gap={10}>
          <ToolTitle>Check your email</ToolTitle>
          <P size={17}>
            If there is an order for {email.trim()}, the link to it is on its way. It works for{" "}
            {FIND_LINK_HOURS} hours.
          </P>
        </Stack>
        <div className="row row--between row--wrap" style={{ gap: "0 20px" }}>
          <button type="button" className="link" aria-busy={busy || undefined} onClick={send}>
            Send it again
          </button>
          <button type="button" className="link" onClick={() => setStep("ask")}>
            Use another email
          </button>
        </div>
      </Stack>
    );
  }
  return (
    <form
      noValidate
      onSubmit={(e: FormEvent) => {
        e.preventDefault();
        send();
      }}
    >
      <Stack gap={[24, 36]}>
        <Stack gap={10}>
          <ToolTitle>Find your order</ToolTitle>
          <P size={17}>No account needed. Type the email you ordered with and we send you a link.</P>
        </Stack>
        <Field
          label="Email"
          type="email"
          name="email"
          autoComplete="email"
          inputMode="email"
          placeholder="you@example.com"
          value={email}
          wrong={wrong}
          onChange={(e) => {
            setEmail(e.target.value);
            setWrong("");
          }}
        />
        <Button type="submit" full busy={busy}>
          Email me a link
        </Button>
        <div>
          <TextLink to={paths.signIn(paths.orders)} size={16}>
            I have an account
          </TextLink>
        </div>
      </Stack>
    </form>
  );
}
