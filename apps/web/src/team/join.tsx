"use client";

import { type AnswerOf, acceptInvite, askForInvite, type lookAtInvite } from "@eightblocks/contracts";
import { INVITE_DAYS } from "@eightblocks/core/live";
import { Button, ButtonLink, Field, Muted, P, Stack, Text, ToolTitle } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import { type FormEvent, useState } from "react";
import { askApi } from "../browser/api";
import { signOut } from "../browser/sign-in";
import { useCall, Wrong } from "../browser/use-call";
import { paths, withQuery } from "../paths";
import { INVITED_AS } from "./team-words";

type Invite = AnswerOf<typeof lookAtInvite>;

/** Behind the button of an invite (Web 6.15). Only whoever can read that inbox comes in. */
export function Join({
  link,
  invite,
  me,
}: {
  readonly link: string;
  readonly invite: Invite;
  readonly me: { readonly name: string; readonly email: string } | null;
}) {
  const [name, setName] = useState(me?.name ?? "");
  const [isAsked, setIsAsked] = useState(false);
  const { busy, wrong, setWrong, run } = useCall();
  const here = `/join/${encodeURIComponent(link)}`;
  const { shop, email } = invite;
  const signInHere = withQuery("/signin", { next: here, email });
  const owns = invite.kind === "handover";

  if (invite.state === "used") {
    return (
      <Stack gap={24}>
        <Stack gap={10}>
          <ToolTitle>This invite was used already</ToolTitle>
          <P size={17}>If it was you, the shop is open for you.</P>
        </Stack>
        <ButtonLink full to={paths.shop(shop.slug)}>
          Open {shop.name}
        </ButtonLink>
      </Stack>
    );
  }
  if (invite.state === "ended") {
    return (
      <Stack gap={24}>
        <Stack gap={10}>
          <ToolTitle>This invite has ended</ToolTitle>
          <P size={17}>
            {isAsked
              ? `${shop.name} knows it now. A new invite comes to ${email}.`
              : `An invite works for ${w.span(INVITE_DAYS)}. ${invite.mayAsk ? "" : `Ask ${invite.by} for a new one.`}`}
          </P>
        </Stack>
        {invite.mayAsk && !isAsked ? (
          <>
            <Wrong>{wrong}</Wrong>
            <Button
              full
              busy={busy}
              onClick={() =>
                void run(async () => {
                  await askApi(askForInvite, { params: { link }, body: {} });
                  setIsAsked(true);
                })
              }
            >
              Ask for a new one
            </Button>
          </>
        ) : null}
      </Stack>
    );
  }

  const title = owns ? `Take over ${shop.name}` : `Join ${shop.name}`;
  const text = owns
    ? `${invite.by} hands the roastery over to you. After your yes the page, the coffees, the team and all new orders are yours. Next you sign the agreement and connect your own bank.`
    : `${invite.by} invited you ${INVITED_AS[invite.role]}`;
  if (me === null) {
    return (
      <Stack gap={24}>
        <Stack gap={10}>
          <ToolTitle>{title}</ToolTitle>
          <P size={17}>{text}</P>
        </Stack>
        <ButtonLink full to={signInHere}>
          {owns ? "Sign in and look at it" : "Sign in and join"}
        </ButtonLink>
        <Muted as="p">
          You sign in with this email: <span className="t--break">{email}</span>. No password.
        </Muted>
      </Stack>
    );
  }
  if (me.email.toLowerCase() !== email.toLowerCase()) {
    return (
      <Stack gap={24}>
        <Stack gap={10}>
          <ToolTitle>This invite is for somebody else</ToolTitle>
          <P size={17}>
            It went to <strong className="t--break">{email}</strong>, and you are signed in as{" "}
            <strong className="t--break">{me.email}</strong>.
          </P>
        </Stack>
        <Button full busy={busy} onClick={() => void run(() => signOut(signInHere))}>
          Sign in with the other address
        </Button>
      </Stack>
    );
  }

  const join = (event: FormEvent) => {
    event.preventDefault();
    if (name.trim() === "") return setWrong("Type your name. Your team sees it.");
    void run(
      async () => {
        const { slug } = await askApi(acceptInvite, { params: { link }, body: { name: name.trim() } });
        // A fresh load: the frame of every page knows the shop at once.
        window.location.assign(paths.shop(slug, owns ? "open/agreement" : ""));
      },
      (error) => (error.code === "code_ended" ? "This invite has ended. Ask for a new one." : null),
    );
  };
  return (
    <form onSubmit={join} noValidate>
      <Stack gap={24}>
        <Stack gap={10}>
          <ToolTitle>{title}</ToolTitle>
          <P size={17}>{text}</P>
        </Stack>
        <Field
          label="Your name"
          autoComplete="name"
          maxLength={80}
          value={name}
          help="We note it when you hand over an order."
          onChange={(e) => {
            setName(e.target.value);
            setWrong("");
          }}
        />
        <Wrong>{wrong}</Wrong>
        <Button type="submit" full busy={busy}>
          {owns ? "Yes, take it over" : "Join"}
        </Button>
        <Text size={15} tone="muted" as="p">
          You are signed in as <span className="t--break">{me.email}</span>.
        </Text>
      </Stack>
    </form>
  );
}
