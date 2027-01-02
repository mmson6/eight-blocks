"use client";
import { CODE_MINUTES, CODE_TRIES } from "@eightblocks/core/live";

import { Button, Choices, Field, Grid, Muted, P, Stack, Text, ToolTitle } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import { type FormEvent, useEffect, useRef, useState } from "react";
import { useEmailCode } from "../account/use-email-code";
import { Wrong } from "../browser/use-call";
import type { ClaimPage } from "../server/claim";
import { claimWords, useClaim } from "./use-claim";

type Way = "email" | "phone" | "other";
const PRESS: Readonly<Record<Way, string>> = {
  email: "Send the code",
  phone: "Call the shop",
  other: "Go on",
};

/**
 * "Show us that it is yours" (Web 6.4). Only contact details that are public already are used. Whoever is not signed in
 * confirms their own address here first, so that we know whom the page belongs to.
 */
export function Prove({
  claim: c,
  me,
}: {
  readonly claim: ClaimPage;
  readonly me: { readonly name: string; readonly email: string } | null;
}) {
  const { listing, ways } = c;
  const [way, setWay] = useState<Way>(ways.email ? "email" : ways.phone ? "phone" : "other");
  const [name, setName] = useState(me?.name ?? "");
  const [email, setEmail] = useState("");
  const { busy, wrong, setWrong, run, go, start, byEmail, byPhone } = useClaim(listing.slug);

  const goOn = () =>
    run(async () => {
      const seen = await start(name, "owner");
      if (seen.step === "yours") return go("done");
      if (way === "email") return byEmail(seen.id);
      if (way === "phone") return byPhone(seen.id);
      go("other");
    }, claimWords);
  const own = useEmailCode({ email, onSignedIn: goOn });

  const send = (event: FormEvent) => {
    event.preventDefault();
    if (name.trim() === "") return setWrong("Type your name, so that we know whose page it is.");
    if (me) return void goOn();
    if (!w.isEmail(email)) return setWrong("Type your own email, like name@example.com.");
    setWrong("");
    void own.send();
  };

  if (!me && own.step !== "email") return <OwnCode email={email} own={own} busy={busy} wrong={wrong} />;
  const closed = ways.opensAt
    ? ` They open again ${w.atMoment(ways.opensAt, c.timeZone, w.dayAt(c.now, c.timeZone))}`
    : "";
  return (
    <form onSubmit={send} noValidate>
      <Stack gap={[20, 28]}>
        <Stack gap={8}>
          <ToolTitle>Show us {listing.name} is yours</ToolTitle>
          <P>Pick one. We only use contact details that are already public.</P>
        </Stack>
        <Choices
          name="way"
          legend="How"
          hideLegend
          value={way}
          onChange={(to) => {
            setWay(to);
            setWrong("");
          }}
          options={[
            ...(ways.email
              ? [
                  {
                    value: "email" as const,
                    title: <span className="t--break">Email a code to {ways.email}</span>,
                    detail: "The address on your website",
                  },
                ]
              : []),
            ...(ways.phone
              ? [
                  {
                    value: "phone" as const,
                    title: `Call ${ways.phone} and read out a code`,
                    detail: `Your public number.${closed}`,
                  },
                ]
              : []),
            {
              value: "other" as const,
              title: "Another way",
              detail: "A word on your website, Instagram, a visit from us, or your license",
            },
          ]}
        />
        <Grid cols={[1, 2]} gap={14}>
          <Field
            label="Your name"
            autoComplete="name"
            maxLength={80}
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              setWrong("");
            }}
          />
          {me ? null : (
            <Field
              label="Your email"
              type="email"
              inputMode="email"
              autoComplete="email"
              placeholder="name@example.com"
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                setWrong("");
              }}
            />
          )}
        </Grid>
        {me ? (
          <Muted as="p">
            The page will belong to <span className="t--break">{me.email}</span>.
          </Muted>
        ) : null}
        <Wrong>{wrong || own.wrong}</Wrong>
        <div>
          <Button type="submit" full="phone" busy={busy || own.busy}>
            {PRESS[way]}
          </Button>
        </div>
        <Muted as="p">
          The page is yours the moment the code is right. It is free, and you can keep it without taking
          orders. We ask for a license only when you want to sell.
        </Muted>
      </Stack>
    </form>
  );
}

/** Six numbers to their own inbox. Then the claim goes on by itself. */
function OwnCode({
  email,
  own,
  busy,
  wrong,
}: {
  readonly email: string;
  readonly own: ReturnType<typeof useEmailCode>;
  readonly busy: boolean;
  readonly wrong: string;
}) {
  const place = useRef<HTMLDivElement>(null);
  useEffect(() => place.current?.querySelector("input")?.focus(), []);
  if (own.step === "ended") {
    return (
      <Stack gap={24}>
        <Stack gap={8}>
          <ToolTitle>That code no longer works</ToolTitle>
          <P>
            A code works for {CODE_MINUTES} minutes and {CODE_TRIES} tries. Ask for a new one and use the
            newest email.
          </P>
        </Stack>
        <div>
          <Button busy={own.busy} onClick={() => void own.send()}>
            Send a new code
          </Button>
        </div>
      </Stack>
    );
  }
  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        void own.check();
      }}
    >
      <Stack gap={[24, 32]}>
        <Stack gap={8}>
          <ToolTitle>First, is this your email?</ToolTitle>
          <P>
            We sent 6 numbers to <strong className="t--break">{email.trim()}</strong>. After them we go on
            with the roastery.
          </P>
        </Stack>
        <div ref={place}>
          <Field
            label="Code"
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={7}
            className="code-field"
            value={own.code}
            wrong={own.wrong || wrong}
            onChange={(e) => own.type(e.target.value)}
          />
        </div>
        <Button type="submit" full="phone" busy={busy || own.busy}>
          Go on
        </Button>
        <div role="status">{own.sent ? <Text size={15}>{own.sent}</Text> : null}</div>
        <div className="row row--wrap" style={{ gap: "4px 24px" }}>
          <button type="button" className="link" onClick={() => void own.send()}>
            Send it again
          </button>
          <button type="button" className="link" onClick={own.startAgain}>
            Use another email
          </button>
        </div>
      </Stack>
    </form>
  );
}
