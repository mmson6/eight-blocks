"use client";

import { type InputOf, reportListing } from "@eightblocks/contracts";
import { Button, ButtonLink, Choices, Field, Muted, P, Stack, TextArea, ToolTitle } from "@eightblocks/ui";
import { type FormEvent, useState } from "react";
import { isEmail } from "../account/use-email-code";
import { askApi } from "../browser/api";
import { useCall, Wrong } from "../browser/use-call";
import { paths } from "../paths";

type Kind = InputOf<typeof reportListing>["body"]["kind"];

/** Anyone can tell us, without an account (Web 6.23). */
export function WrongForm({
  market,
  slug,
  name,
  claimed,
  first,
}: {
  readonly market: string;
  readonly slug: string;
  readonly name: string;
  /** Somebody keeps this page already. */
  readonly claimed: boolean;
  readonly first: Kind;
}) {
  const [kind, setKind] = useState<Kind>(first);
  const [right, setRight] = useState("");
  const [email, setEmail] = useState("");
  const [done, setDone] = useState(false);
  const { busy, wrong, setWrong, run } = useCall();
  const remove = kind === "remove_my_page";
  const send = (event: FormEvent) => {
    event.preventDefault();
    if (kind === "facts" && right.trim() === "")
      return setWrong("Tell us what is right, so that we can check it.");
    if (remove && email.trim() === "")
      return setWrong("We need your email, to check that the page is yours.");
    if (email.trim() !== "" && !isEmail(email)) return setWrong("Type your email, like name@example.com.");
    void run(async () => {
      await askApi(reportListing, {
        params: { listing: slug },
        body: { kind, body: right.trim() || null, email: email.trim() || null },
      });
      setDone(true);
      window.scrollTo({ top: 0 });
    });
  };
  const page = paths.roaster(market, slug);
  if (done) {
    return (
      <Stack gap={24}>
        <Stack gap={8}>
          <Muted>{name}</Muted>
          <ToolTitle>Thank you</ToolTitle>
          <P size={17}>
            {remove
              ? "We take the page down today. Then we write to you to check that it is yours."
              : "We check it and fix it within two working days."}
            {!remove && email.trim() !== "" ? " You hear from us when it is done." : ""}
          </P>
        </Stack>
        <div>
          <ButtonLink look="second" to={page}>
            Back to the page
          </ButtonLink>
        </div>
      </Stack>
    );
  }
  return (
    <form onSubmit={send} noValidate>
      <Stack gap={[24, 36]}>
        <Stack gap={8}>
          <Muted>{name}</Muted>
          <ToolTitle>What is wrong?</ToolTitle>
          <P size={17}>Anyone can tell us. We check and fix it within two working days.</P>
        </Stack>
        <Choices
          name="kind"
          legend="What is wrong?"
          hideLegend
          value={kind}
          onChange={(to) => {
            setKind(to);
            setWrong("");
          }}
          options={[
            { value: "facts", title: "The hours, address, or phone" },
            { value: "closed_for_good", title: "It is closed for good" },
            { value: "does_not_roast", title: "They do not roast there" },
            { value: "old_price", title: "A price is old" },
            {
              value: "remove_my_page",
              title: "This is my roastery, and I want the page removed",
              detail: "We take it down the same day, then check that it is yours",
            },
          ]}
        />
        <TextArea
          label={remove ? "Anything we should know?" : "What is right?"}
          optional={kind !== "facts"}
          rows={3}
          maxLength={2000}
          placeholder={kind === "facts" ? "They open at 7:30 on weekdays now." : ""}
          value={right}
          onChange={(e) => {
            setRight(e.target.value);
            setWrong("");
          }}
        />
        <Field
          label="Your email"
          type="email"
          inputMode="email"
          autoComplete="email"
          optional={!remove}
          help={remove ? "The one of the roastery, if you can." : "Only if you want to hear back."}
          value={email}
          onChange={(e) => {
            setEmail(e.target.value);
            setWrong("");
          }}
        />
        <Wrong>{wrong}</Wrong>
        <div className="row row--wrap" style={{ gap: 12 }}>
          <Button type="submit" full="phone" busy={busy}>
            Send
          </Button>
          {claimed ? null : (
            <ButtonLink look="second" full="phone" to={paths.claim(slug)}>
              This is my roastery
            </ButtonLink>
          )}
        </div>
      </Stack>
    </form>
  );
}
