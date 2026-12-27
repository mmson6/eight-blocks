"use client";

import { ApiError, listTalks, type Talk, writeToUs } from "@eightblocks/contracts";
import { Button, Field, Inline, Muted, P, Stack, Text, Title, ToolTitle } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import { type FormEvent, useCallback, useEffect, useState } from "react";
import { askApi } from "../browser/api";
import { useCall, Wrong } from "../browser/use-call";
import { Bubbles } from "../orders/talk";
import { paths } from "../paths";

/** What we talked about (Web 3.35, without an order). New lines appear by themselves while the page is open. */
export function Talks({
  first,
  answerHours,
}: {
  readonly first: readonly Talk[];
  /** A rule of the city. */
  readonly answerHours: number;
}) {
  const [talks, setTalks] = useState(first);
  const load = useCallback(async () => {
    try {
      const next = (await askApi(listTalks, {})).talks;
      setTalks((now) => (sizeOf(now) === sizeOf(next) ? now : next));
    } catch (error) {
      if (!(error instanceof ApiError)) throw error;
    }
  }, []);
  useEffect(() => {
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") void load();
    }, 8000);
    return () => clearInterval(timer);
  }, [load]);

  const [newest, ...others] = talks;
  return (
    <Stack gap={[24, 32]}>
      <Stack gap={8}>
        <ToolTitle>Talking with us</ToolTitle>
        {newest ? null : (
          <P size={17}>
            You have not written to us yet. A person answers within {w.workingHours(answerHours)}, 9 to 5,
            Monday to Friday.
          </P>
        )}
      </Stack>
      <OneTalk talk={newest ?? null} onSent={load} />
      {others.map((t) => (
        <section key={t.id} className="talk-before">
          <Title as="h2">{titleOf(t)}</Title>
          <Bubbles talk={t} />
        </section>
      ))}
    </Stack>
  );
}

const sizeOf = (talks: readonly Talk[]): string =>
  talks.map((t) => `${t.id}:${t.lines.length}:${t.status}`).join(" ");

const titleOf = (t: Talk): string =>
  t.orderNumber ? `About ${t.orderNumber}` : `From ${w.day(w.dayAt(t.startedAt, t.timeZone), t.today)}`;

function OneTalk({ talk: t, onSent }: { readonly talk: Talk | null; readonly onSent: () => Promise<void> }) {
  const [text, setText] = useState("");
  const { busy, wrong, run } = useCall();
  // What is solved stays as it is. The next question starts a new conversation.
  const goesOn = t !== null && t.status !== "closed" && !t.orderNumber;
  const send = (event: FormEvent) => {
    event.preventDefault();
    const body = text.trim();
    if (!body) return;
    void run(async () => {
      await askApi(writeToUs, { body: { body, talkId: goesOn ? t.id : null } });
      setText("");
      await onSent();
    });
  };
  return (
    <Stack gap={[20, 24]}>
      {t ? <Bubbles talk={t} /> : null}
      {t?.orderNumber ? (
        <Text as="p">
          This was about an order. <Inline to={paths.order(t.orderNumber, "talk")}>Go on there</Inline>.
        </Text>
      ) : null}
      {t?.answerBy && t.status === "open" ? (
        <Muted as="p">
          A person answers by {w.dayAndTime(t.answerBy, t.timeZone, t.today)}. We email you, so you can close
          this page.
        </Muted>
      ) : null}
      <form onSubmit={send} className="write">
        <Field
          label={goesOn ? "Write to us" : "Ask something new"}
          name="line"
          value={text}
          maxLength={4000}
          placeholder="Your message"
          onChange={(e) => setText(e.target.value)}
        />
        <Button type="submit" busy={busy}>
          Send
        </Button>
      </form>
      <Wrong>{wrong}</Wrong>
    </Stack>
  );
}
