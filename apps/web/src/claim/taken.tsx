"use client";

import { Button, Choices, Field, Muted, P, Stack, ToolTitle } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import { type FormEvent, useState } from "react";
import { Wrong } from "../browser/use-call";
import { paths, withQuery } from "../paths";
import type { ClaimPage } from "../server/claim";
import { claimWords, useClaim } from "./use-claim";

type Says = "works_there" | "owner";

/** Somebody has the page already (Web 6.14). Nothing is taken from them by a claim alone. */
export function Taken({
  claim: c,
  me,
}: {
  readonly claim: ClaimPage;
  readonly me: { readonly name: string; readonly email: string } | null;
}) {
  const { listing } = c;
  const [says, setSays] = useState<Says>("works_there");
  const [name, setName] = useState(me?.name ?? "");
  const { busy, wrong, setWrong, run, go, follow, start } = useClaim(listing.slug);
  const send = (event: FormEvent) => {
    event.preventDefault();
    if (!me) {
      window.location.assign(withQuery("/signin", { next: paths.claim(listing.slug) }));
      return;
    }
    if (name.trim() === "") return setWrong("Type your name. The owner reads it.");
    void run(async () => {
      const seen = await start(name, says);
      if (says === "works_there" || seen.step === "yours") return follow(seen);
      go("other?way=license");
    }, claimWords);
  };
  const days = w.numberWord(c.ownerDays);
  return (
    <form onSubmit={send} noValidate>
      <Stack gap={[24, 40]}>
        <Stack gap={8}>
          <Muted>{listing.name}</Muted>
          <ToolTitle>This page already has an owner</ToolTitle>
          {c.owner ? <P size={17}>Someone confirmed it on {w.monthDayYear(c.owner.since)}.</P> : null}
        </Stack>
        <Choices
          name="says"
          legend="Who are you?"
          hideLegend
          value={says}
          onChange={setSays}
          options={[
            {
              value: "works_there",
              title: "I work there",
              detail: `We ask the owner. They have ${days} days to answer`,
            },
            {
              value: "owner",
              title: "I am the owner, and this is wrong",
              detail:
                "Send your license. A person compares it within one working day. Until then nobody can change name, address, or bank",
            },
          ]}
        />
        {me ? (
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
        ) : null}
        <Wrong>{wrong}</Wrong>
        <Button type="submit" full="phone" busy={busy}>
          {me ? "Continue" : "Sign in and continue"}
        </Button>
      </Stack>
    </form>
  );
}
