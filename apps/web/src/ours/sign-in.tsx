"use client";
import { CODE_MINUTES, CODE_TRIES } from "@eightblocks/core/live";

import { Button, Field, Muted, P, Stack, Text, ToolTitle } from "@eightblocks/ui";
import { useRouter } from "next/navigation";
import { type FormEvent, useState } from "react";
import { SignOut } from "../account/sign-out";
import { SignOutLine } from "../account/sign-out-line";
import { useEmailCode } from "../account/use-email-code";
import { wentWrong } from "../browser/api";
import { makePasskey, passkeyWords, showPasskey } from "../browser/passkey";
import { Wrong } from "../browser/use-call";
import { paths } from "../paths";

/** "Admin": a code to the work email, and then the passkey (Web 10.18). */
export function OurSignIn({
  next,
  me,
  passkey,
}: {
  readonly next: string;
  /** Who is signed in already, and whether that is one of us. */
  readonly me: { readonly email: string; readonly name: string | null } | null;
  readonly passkey: "none" | "asked" | null;
}) {
  if (!me) return <ByCode />;
  if (passkey === null) return <NotOnTheList email={me.email} />;
  return <ByPasskey next={next} name={me.name ?? ""} isFirst={passkey === "none"} />;
}

function ByCode() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const c = useEmailCode({ email, onSignedIn: () => router.refresh() });
  const send = (event: FormEvent) => {
    event.preventDefault();
    void c.send();
  };
  const check = (event: FormEvent) => {
    event.preventDefault();
    void c.check();
  };
  if (c.step !== "email") {
    const ended = c.step === "ended";
    return (
      <form onSubmit={check} noValidate className="stack" style={{ gap: 24 }}>
        <Stack gap={10}>
          <ToolTitle>{ended ? "That code no longer works" : "Check your email"}</ToolTitle>
          <P size={17}>
            {ended
              ? `A code works for ${CODE_MINUTES} minutes and ${CODE_TRIES} tries.`
              : `We sent 6 numbers to ${email.trim()}. They work for ${CODE_MINUTES} minutes.`}
          </P>
        </Stack>
        {ended ? null : (
          <>
            <Field
              label="Code"
              name="code"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={7}
              className="code-field"
              value={c.code}
              wrong={c.wrong}
              onChange={(e) => c.type(e.target.value)}
            />
            <Button type="submit" full busy={c.busy}>
              Go on
            </Button>
          </>
        )}
        <div role="status">{c.sent ? <Text size={15}>{c.sent}</Text> : null}</div>
        <button type="button" className="link" onClick={() => void c.send()}>
          Send a new code
        </button>
      </form>
    );
  }
  return (
    <form onSubmit={send} noValidate className="stack" style={{ gap: 24 }}>
      <Stack gap={10}>
        <ToolTitle>Admin</ToolTitle>
        <P size={17}>Only people on the staff list can sign in.</P>
      </Stack>
      <Field
        label="Work email"
        type="email"
        name="email"
        inputMode="email"
        autoComplete="email"
        placeholder="you@eightblocks.market"
        value={email}
        wrong={c.wrong}
        onChange={(e) => {
          setEmail(e.target.value);
          c.setWrong("");
        }}
      />
      <Button type="submit" full busy={c.busy}>
        Email me a code
      </Button>
      <Muted as="p">After the code, we ask for your passkey.</Muted>
    </form>
  );
}

const NotOnTheList = ({ email }: { readonly email: string }) => (
  <Stack gap={24}>
    <Stack gap={10}>
      <ToolTitle>Not on the staff list</ToolTitle>
      <P size={17}>
        You are signed in as {email}. Somebody who may do everything can add this address under “Staff and
        log”.
      </P>
    </Stack>
    <SignOut full to={paths.admin("signin")}>
      Use another address
    </SignOut>
  </Stack>
);

function ByPasskey({
  next,
  name,
  isFirst,
}: {
  readonly next: string;
  readonly name: string;
  readonly isFirst: boolean;
}) {
  const [busy, setBusy] = useState(false);
  const [wrong, setWrong] = useState("");
  const go = async () => {
    setBusy(true);
    setWrong("");
    try {
      await (isFirst ? makePasskey("Admin", true) : showPasskey());
      // A fresh load, so every part of the page knows that the door is open.
      window.location.assign(next);
    } catch (error) {
      setWrong(passkeyWords(error) ?? wentWrong(error));
      setBusy(false);
    }
  };
  return (
    <Stack gap={24}>
      <Stack gap={10}>
        <ToolTitle>{isFirst ? "Make your passkey" : `Hello, ${name.split(" ")[0]}`}</ToolTitle>
        <P size={17}>
          {isFirst
            ? "Your device keeps it and shows it with your finger, your face, or its code. From now on nobody gets in here without it, also not with your email."
            : "Show your passkey. We ask once a day."}
        </P>
      </Stack>
      <Wrong>{wrong}</Wrong>
      <Button full busy={busy} onClick={() => void go()}>
        {isFirst ? "Make a passkey" : "Show my passkey"}
      </Button>
      {isFirst ? null : (
        <Muted as="p">
          Lost the device? Somebody else of us can let you make a new one, under “Staff and log”.
        </Muted>
      )}
      <SignOutLine className="link" to={paths.admin("signin")} />
    </Stack>
  );
}
