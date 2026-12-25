"use client";

import { Button, Field, Inline, Muted, P, Stack, Text, ToolTitle } from "@hereabouts/ui";
import { type FormEvent, useEffect, useRef, useState } from "react";
import { wentWrong } from "../browser/api";
import { auth } from "../browser/sign-in";
import { paths } from "../paths";
import { useEmailCode } from "./use-email-code";

export function SignIn({
  next,
  email: first,
  ways,
}: {
  readonly next: string;
  readonly email: string;
  readonly ways: readonly ("apple" | "google")[];
}) {
  const [email, setEmail] = useState(first);
  // A fresh load: every part of the page knows at once who is here.
  const c = useEmailCode({ email, onSignedIn: () => window.location.assign(next) });
  const { step, busy, wrong, setWrong, setBusy } = c;
  const codeField = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (step === "code") codeField.current?.querySelector("input")?.focus();
  }, [step]);
  const sendCode = (event: FormEvent) => {
    event.preventDefault();
    void c.send();
  };
  const tryCode = (event: FormEvent) => {
    event.preventDefault();
    void c.check();
  };

  async function goTo(provider: "apple" | "google") {
    setBusy(true);
    try {
      const { url } = await auth<{ url?: string }>("/sign-in/social", { provider, callbackURL: next });
      if (url) window.location.assign(url);
    } catch (error) {
      setWrong(wentWrong(error));
      setBusy(false);
    }
  }

  const another = (
    <button type="button" className="link" onClick={c.startAgain}>
      Use another email
    </button>
  );

  if (step === "ended") {
    return (
      <>
        <Stack gap={10}>
          <ToolTitle>That code no longer works</ToolTitle>
          <P size={17}>
            A code works for 10 minutes and 5 tries. Ask for a new one and use the newest email.
          </P>
        </Stack>
        <Button full busy={busy} onClick={() => void c.send()}>
          Send a new code
        </Button>
        <Stack>
          <Muted>Nothing arrived? Look in spam for hello@hereabouts.coffee.</Muted>
          <div>{another}</div>
        </Stack>
      </>
    );
  }

  if (step === "code") {
    return (
      <form onSubmit={tryCode} noValidate className="stack" style={{ gap: 24 }}>
        <Stack gap={10}>
          <ToolTitle>Check your email</ToolTitle>
          <P size={17}>We sent 6 numbers to {email.trim()}. They work for 10 minutes.</P>
        </Stack>
        <div ref={codeField}>
          <Field
            label="Code"
            name="code"
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={7}
            className="code-field"
            value={c.code}
            wrong={wrong}
            onChange={(e) => c.type(e.target.value)}
          />
        </div>
        <Button type="submit" full busy={busy}>
          Sign in
        </Button>
        <div role="status">{c.sent ? <Text size={15}>{c.sent}</Text> : null}</div>
        <div className="row row--wrap row--between" style={{ gap: "0 20px" }}>
          <button type="button" className="link" onClick={() => void c.send()}>
            Send a new code
          </button>
          {another}
        </div>
      </form>
    );
  }

  return (
    <>
      <Stack gap={8}>
        <ToolTitle>Sign in or join</ToolTitle>
        <P>One account for every roaster. No password.</P>
      </Stack>
      {ways.length > 0 ? (
        <>
          <Stack gap={10}>
            {ways.includes("apple") ? (
              <Button look="ink" full onClick={() => void goTo("apple")}>
                Continue with Apple
              </Button>
            ) : null}
            {ways.includes("google") ? (
              <Button look="second" full onClick={() => void goTo("google")}>
                Continue with Google
              </Button>
            ) : null}
          </Stack>
          <div className="row" style={{ gap: 12 }}>
            <hr className="rule grow" />
            <Muted size={14}>or</Muted>
            <hr className="rule grow" />
          </div>
        </>
      ) : null}
      <form onSubmit={sendCode} noValidate className="stack" style={{ gap: 12 }}>
        <Field
          label="Email"
          type="email"
          name="email"
          autoComplete="email webauthn"
          inputMode="email"
          placeholder="you@example.com"
          value={email}
          wrong={wrong}
          onChange={(e) => setEmail(e.target.value)}
        />
        <Button type="submit" full busy={busy}>
          Email me a code
        </Button>
      </form>
      <Muted size={14} as="p">
        New here? The same button makes your account. By using it you agree to the{" "}
        <Inline to={paths.terms}>terms</Inline> and the <Inline to={paths.privacy}>privacy page</Inline>. You
        can also check out as a guest.
      </Muted>
    </>
  );
}
