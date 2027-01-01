"use client";

import { ApiError, askForCopy, saveName, signOutElsewhere } from "@eightblocks/contracts";
import { COPY_DAYS } from "@eightblocks/core/live";
import { Button, Facts, Field, Grid, Muted, P, Row, SmallTitle, Stack, Text } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { askApi } from "../browser/api";
import { auth } from "../browser/sign-in";
import { useCall, Wrong } from "../browser/use-call";
import { paths } from "../paths";
import { Passkeys } from "./passkeys";

const TRIES = 5;

/** Name and email (Web 4.3). A new address counts once its owner has typed the numbers we sent there. */
export function DetailsForm({ name: first, email: now }: { readonly name: string; readonly email: string }) {
  const router = useRouter();
  const { busy, wrong, setWrong, run } = useCall();
  const [name, setName] = useState(first);
  const [email, setEmail] = useState(now);
  const [step, setStep] = useState<"form" | "code">("form");
  const [code, setCode] = useState("");
  const [tries, setTries] = useState(TRIES);
  const [codeWrong, setCodeWrong] = useState("");
  const [tried, setTried] = useState(false);
  const [saved, setSaved] = useState("");
  const codeField = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (step === "code") codeField.current?.querySelector("input")?.focus();
  }, [step]);

  const to = email.trim().toLowerCase();
  const nameWrong = name.trim() === "" ? "Type the name you give at the counter." : null;
  const emailWrong = w.isEmail(to) ? null : "Type an email, like name@example.com.";

  const askForCode = async () => {
    await auth("/email-otp/request-email-change", { newEmail: to });
    setCode("");
    setCodeWrong("");
    setTries(TRIES);
    setStep("code");
  };
  const save = () => {
    setTried(true);
    setSaved("");
    if (nameWrong || emailWrong) return;
    void run(async () => {
      if (name.trim() !== first) {
        await askApi(saveName, { body: { name: name.trim() } });
        router.refresh();
      }
      if (to === now) setSaved("Saved");
      else await askForCode();
    });
  };
  const check = () => {
    const digits = code.replace(/\D/g, "");
    if (digits.length !== 6) {
      setCodeWrong("The code has 6 numbers.");
      return;
    }
    void run(async () => {
      try {
        await auth("/email-otp/change-email", { newEmail: to, otp: digits });
        setStep("form");
        setSaved(`From now on we write to ${to}.`);
        router.refresh();
      } catch (error) {
        const why = error instanceof ApiError ? error.code : "";
        const left = tries - 1;
        if (why === "INVALID_OTP" && left > 0) {
          setTries(left);
          setCodeWrong(`That code is not right. You have ${left} more ${left === 1 ? "try" : "tries"}.`);
        } else if (why === "INVALID_OTP" || why === "OTP_EXPIRED" || why === "TOO_MANY_ATTEMPTS") {
          setCodeWrong("That code no longer works. Send a new one.");
        } else throw error;
      }
    });
  };

  if (step === "code") {
    return (
      <form
        noValidate
        style={{ maxWidth: 440 }}
        onSubmit={(e) => {
          e.preventDefault();
          check();
        }}
      >
        <Stack gap={18}>
          <Stack gap={6}>
            <SmallTitle>Check {to}</SmallTitle>
            <P size={16}>We sent 6 numbers there. Type them, and this is your address from now on.</P>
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
              wrong={codeWrong}
              onChange={(e) => setCode(e.target.value.replace(/[^\d ]/g, ""))}
            />
          </div>
          <Row gap={10} wrap>
            <Button type="submit" busy={busy}>
              Use this address
            </Button>
            <Button look="second" onClick={() => void run(askForCode)}>
              Send a new code
            </Button>
          </Row>
          <Wrong>{wrong}</Wrong>
          <Muted>
            Nothing arrived? Look in spam. An address that has an account of its own cannot be used twice.
          </Muted>
          <div>
            <button
              type="button"
              className="link"
              onClick={() => {
                setEmail(now);
                setStep("form");
                setWrong("");
              }}
            >
              Keep {now}
            </button>
          </div>
        </Stack>
      </form>
    );
  }
  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
    >
      <Stack gap={16}>
        <Grid cols={[1, 2]} gap={16}>
          <Field
            label="Name"
            autoComplete="name"
            maxLength={80}
            help="The name you give at pickup."
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              setSaved("");
            }}
            wrong={tried ? nameWrong : null}
          />
          <Field
            label="Email"
            type="email"
            inputMode="email"
            autoComplete="email"
            help="A new address gets a code first."
            value={email}
            onChange={(e) => {
              setEmail(e.target.value);
              setSaved("");
            }}
            wrong={tried ? emailWrong : null}
          />
        </Grid>
        <Row gap={14}>
          <Button type="submit" small busy={busy}>
            Save
          </Button>
          <span role="status">{saved ? <Text size={15}>{saved}</Text> : null}</span>
        </Row>
        <Wrong>{wrong}</Wrong>
      </Stack>
    </form>
  );
}

const WAY = { apple: "Apple", google: "Google" } as const;

/** Google and Apple can be added to an account. The code by email always works. */
export function WaysToSignIn({
  email,
  ways,
  here,
  others,
  failed,
}: {
  readonly email: string;
  readonly ways: readonly { readonly way: "apple" | "google"; readonly connected: boolean }[];
  readonly here: string;
  readonly others: readonly string[];
  /** They came back from Google or Apple, and it did not work. */
  readonly failed: "apple" | "google" | null;
}) {
  const router = useRouter();
  const { busy, wrong, run } = useCall();
  const connect = (provider: "apple" | "google") =>
    run(async () => {
      const { url } = await auth<{ url?: string }>("/link-social", {
        provider,
        callbackURL: paths.account,
        errorCallbackURL: `${paths.account}?with=${provider}`,
      });
      if (url) window.location.assign(url);
    });
  const known = [...new Set(others.map((d) => (d === "A browser" ? "another browser" : d)))];
  const elsewhere = known.length > 3 ? [`${others.length} other places`] : known;
  return (
    <Stack gap={14}>
      <SmallTitle>Ways to sign in</SmallTitle>
      <Facts
        rows={[
          ["Email code", email],
          ["Passkey", <Passkeys key="passkeys" email={email} here={here} />],
          ...ways.map(
            ({ way, connected }) =>
              [
                WAY[way],
                connected ? (
                  "Connected"
                ) : (
                  <button
                    key={way}
                    type="button"
                    className="link"
                    aria-busy={busy || undefined}
                    onClick={() => void connect(way)}
                  >
                    Connect<span className="sr-only"> {WAY[way]}</span>
                  </button>
                ),
              ] as const,
          ),
          ["Signed in on", w.list([`${here} (this one)`, ...elsewhere])],
        ]}
      />
      {others.length > 0 ? (
        <Row>
          <Button
            look="second"
            small
            busy={busy}
            onClick={() =>
              void run(async () => {
                await askApi(signOutElsewhere, {});
                router.refresh();
              })
            }
          >
            Sign out everywhere else
          </Button>
        </Row>
      ) : null}
      <Wrong>
        {wrong ||
          (failed
            ? `${WAY[failed]} could not be connected. Maybe it belongs to another account here already.`
            : "")}
      </Wrong>
    </Stack>
  );
}

export function CopyOfData({ email }: { readonly email: string }) {
  const { busy, wrong, run } = useCall();
  const [asked, setAsked] = useState(false);
  return (
    <Stack gap={12}>
      <SmallTitle>A copy of your data</SmallTitle>
      <P size={16}>Orders, addresses, notes and settings in one file. We email you a link to it.</P>
      <div role="status">
        {asked ? (
          <Text strong size={15}>
            On its way to {email}. The link works for {COPY_DAYS} days.
          </Text>
        ) : (
          <Button
            look="second"
            small
            busy={busy}
            onClick={() =>
              void run(async () => {
                await askApi(askForCopy, {});
                setAsked(true);
              })
            }
          >
            Send me a copy
          </Button>
        )}
      </div>
      <Wrong>{wrong}</Wrong>
    </Stack>
  );
}
