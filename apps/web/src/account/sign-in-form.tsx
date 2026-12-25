"use client";

import { ApiError } from "@hereabouts/contracts";
import { Button, Field, Inline, Muted, P, Stack, Text, ToolTitle } from "@hereabouts/ui";
import { type FormEvent, useEffect, useRef, useState } from "react";
import { wentWrong } from "../browser/api";
import { auth } from "../browser/sign-in";
import { paths } from "../paths";

type Step = "email" | "code" | "ended";
const TRIES = 5;

export function SignIn({
  next,
  email: first,
  ways,
}: {
  readonly next: string;
  readonly email: string;
  readonly ways: readonly ("apple" | "google")[];
}) {
  const [step, setStep] = useState<Step>("email");
  const [email, setEmail] = useState(first);
  const [code, setCode] = useState("");
  const [tries, setTries] = useState(TRIES);
  const [wrong, setWrong] = useState("");
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState("");
  const codeField = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (step === "code") codeField.current?.querySelector("input")?.focus();
  }, [step]);

  async function sendCode(event?: FormEvent) {
    event?.preventDefault();
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) {
      setWrong("Type your email, like name@example.com.");
      return;
    }
    setBusy(true);
    setWrong("");
    try {
      await auth("/email-otp/send-verification-otp", { email: email.trim().toLowerCase(), type: "sign-in" });
      setSent(step === "code" ? "A new code is on its way. Use the newest email." : "");
      setCode("");
      setTries(TRIES);
      setStep("code");
    } catch (error) {
      setWrong(wentWrong(error));
    }
    setBusy(false);
  }

  async function tryCode(event?: FormEvent, typed = code) {
    event?.preventDefault();
    const digits = typed.replace(/\D/g, "");
    if (digits.length !== 6) {
      setWrong("The code has 6 numbers.");
      return;
    }
    setBusy(true);
    setWrong("");
    try {
      await auth("/sign-in/email-otp", { email: email.trim().toLowerCase(), otp: digits });
      // A fresh load: every part of the page knows at once who is here.
      window.location.assign(next);
      return;
    } catch (error) {
      const why = error instanceof ApiError ? error.code : "";
      const left = tries - 1;
      if (why === "OTP_EXPIRED" || why === "TOO_MANY_ATTEMPTS" || (why === "INVALID_OTP" && left <= 0)) {
        setStep("ended");
      } else if (why === "INVALID_OTP") {
        setTries(left);
        setWrong(`That code is not right. You have ${left} more ${left === 1 ? "try" : "tries"}.`);
      } else {
        setWrong(wentWrong(error));
      }
    }
    setBusy(false);
  }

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
    <button
      type="button"
      className="link"
      onClick={() => {
        setStep("email");
        setWrong("");
        setSent("");
      }}
    >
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
        <Button full busy={busy} onClick={() => void sendCode()}>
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
            value={code}
            wrong={wrong}
            onChange={(e) => {
              const typed = e.target.value.replace(/[^\d ]/g, "");
              setCode(typed);
              if (typed.replace(/\D/g, "").length === 6 && !busy) void tryCode(undefined, typed);
            }}
          />
        </div>
        <Button type="submit" full busy={busy}>
          Sign in
        </Button>
        <div role="status">{sent ? <Text size={15}>{sent}</Text> : null}</div>
        <div className="row row--wrap row--between" style={{ gap: "0 20px" }}>
          <button type="button" className="link" onClick={() => void sendCode()}>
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
