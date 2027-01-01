"use client";
import { CODE_MINUTES, CODE_TRIES } from "@eightblocks/core/live";

import { Button, Field, Inline, Muted, Note, P, Stack, Text, ToolTitle } from "@eightblocks/ui";
import { type FormEvent, useEffect, useRef, useState } from "react";
import { wentWrong } from "../browser/api";
import { knowsPasskeys, passkeyWords, showPasskey } from "../browser/passkey";
import { auth } from "../browser/sign-in";
import { Wrong } from "../browser/use-call";
import { paths } from "../paths";
import { useEmailCode } from "./use-email-code";

type Way = "apple" | "google";
const WAY = { apple: "Apple", google: "Google" } as const;

export function SignIn({
  next,
  email: first,
  ways,
  trouble,
}: {
  readonly next: string;
  readonly email: string;
  readonly ways: readonly Way[];
  /** They came back from Google or Apple without being signed in. */
  readonly trouble: { readonly came: Way; readonly isKnown: boolean } | null;
}) {
  const [known, setKnown] = useState(trouble?.isKnown ?? false);
  const [email, setEmail] = useState(first);
  // A fresh load: every part of the page knows at once who is here.
  const c = useEmailCode({ email, onSignedIn: () => window.location.assign(next) });
  const { step, busy, wrong, setWrong, setBusy } = c;
  const codeField = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (step === "code") codeField.current?.querySelector("input")?.focus();
  }, [step]);
  const [hasKeys, setHasKeys] = useState(false);
  const [keyWrong, setKeyWrong] = useState("");
  useEffect(() => setHasKeys(knowsPasskeys()), []);
  /** The device asks by itself which key it shall show. Nobody has to type an email for that. */
  async function withKey() {
    setBusy(true);
    setKeyWrong("");
    try {
      await showPasskey();
      window.location.assign(next);
    } catch (error) {
      setKeyWrong(passkeyWords(error) ?? wentWrong(error));
      setBusy(false);
    }
  }
  const sendCode = (event: FormEvent) => {
    event.preventDefault();
    void c.send();
  };
  const tryCode = (event: FormEvent) => {
    event.preventDefault();
    void c.check();
  };

  async function goTo(provider: Way) {
    setBusy(true);
    try {
      const { url } = await auth<{ url?: string }>("/sign-in/social", {
        provider,
        callbackURL: next,
        errorCallbackURL: `${paths.signIn(next)}&with=${provider}`,
      });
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
            A code works for {CODE_MINUTES} minutes and {CODE_TRIES} tries. Ask for a new one and use the
            newest email.
          </P>
        </Stack>
        <Button full busy={busy} onClick={() => void c.send()}>
          Send a new code
        </Button>
        <Stack>
          <Muted>Nothing arrived? Look in spam for hello@eightblocks.market.</Muted>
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
          <P size={17}>
            We sent 6 numbers to {email.trim()}. They work for {CODE_MINUTES} minutes.
          </P>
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

  if (known && trouble) {
    const other = ways.find((way) => way !== trouble.came);
    return (
      <>
        <Stack gap={10}>
          <ToolTitle>We know you already</ToolTitle>
          <P size={17}>
            There is an account here with the address that {WAY[trouble.came]} gave us. Use it, so your orders
            stay in one place.
          </P>
        </Stack>
        <Wrong>{wrong}</Wrong>
        <Stack gap={10}>
          <Button full onClick={() => setKnown(false)}>
            Email me a code
          </Button>
          {other ? (
            <Button look="second" full busy={busy} onClick={() => void goTo(other)}>
              Continue with {WAY[other]}
            </Button>
          ) : null}
        </Stack>
        <Muted>After that you can connect {WAY[trouble.came]} in your account.</Muted>
      </>
    );
  }

  return (
    <>
      <Stack gap={8}>
        <ToolTitle>Sign in or join</ToolTitle>
        <P>One account for every roaster. No password.</P>
      </Stack>
      {trouble && !trouble.isKnown ? (
        <Note title={`${WAY[trouble.came]} did not sign you in`}>
          <span>Try it once more, or use a code by email.</span>
        </Note>
      ) : null}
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
      {hasKeys ? (
        <div style={{ textAlign: "center" }}>
          <button type="button" className="link" aria-busy={busy || undefined} onClick={() => void withKey()}>
            Use a passkey
          </button>
          <Wrong>{keyWrong}</Wrong>
        </div>
      ) : null}
      <Muted size={14} as="p">
        New here? The same button makes your account. By using it you agree to the{" "}
        <Inline to={paths.terms}>terms</Inline> and the <Inline to={paths.privacy}>privacy page</Inline>. You
        can also check out as a guest.
      </Muted>
    </>
  );
}
