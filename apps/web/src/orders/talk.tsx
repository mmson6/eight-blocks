"use client";

import {
  ApiError,
  getTalk,
  type Order,
  type Talk,
  wasItAllRight,
  writeAboutOrder,
} from "@eightblocks/contracts";
import { Button, Field, Muted, Note, Stack, Text } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import { type FormEvent, useCallback, useEffect, useRef, useState } from "react";
import { askApi } from "../browser/api";
import { useCall, Wrong } from "../browser/use-call";
import { coffeesOf } from "./order-words";
import { Top } from "./top";

const WHO = { customer: "You", us: "Eight Blocks" } as const;

/** Lines of a conversation, ours at the left, theirs at the right. */
export function Bubbles({ talk: t }: { readonly talk: Talk }) {
  return (
    <ol className="bubbles" aria-label="Conversation">
      {t.lines.map((l, i) => {
        const body = w.talkLine(l.body, t.shop ? w.shortShop(t.shop) : "the roaster");
        const today = w.dayAt(l.at, t.timeZone) === t.today;
        const when = today ? w.time(l.at, t.timeZone) : w.dayAndTime(l.at, t.timeZone, t.today);
        const who = l.author === "roastery" ? (t.shop ?? "The roaster") : WHO[l.author];
        return (
          // biome-ignore lint/suspicious/noArrayIndexKey: lines only come at the end
          <li key={i} className={l.author === "customer" ? "bubble bubble--me" : "bubble"}>
            <span className="bubble__text">{body}</span>
            <Muted size={14}>
              {who}, {when}
            </Muted>
          </li>
        );
      })}
    </ol>
  );
}

/** "Talking with us" (Web 3.35). New lines appear by themselves while the page is open. */
export function OrderTalk({ order: o, first }: { readonly order: Order; readonly first: Talk | null }) {
  const [talk, setTalk] = useState(first);
  const [text, setText] = useState("");
  const { busy, wrong, run } = useCall();
  const end = useRef<HTMLDivElement>(null);

  const load = useCallback(async () => {
    try {
      const next = await askApi(getTalk, { params: { number: o.number } });
      setTalk((now) =>
        now && now.lines.length === next.lines.length && now.status === next.status ? now : next,
      );
    } catch (error) {
      // No conversation yet, or no signal. The next look finds out.
      if (!(error instanceof ApiError)) throw error;
    }
  }, [o.number]);
  useEffect(() => {
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") void load();
    }, 8000);
    return () => clearInterval(timer);
  }, [load]);

  const send = (event: FormEvent) => {
    event.preventDefault();
    const body = text.trim();
    if (!body) return;
    void run(async () => {
      await askApi(writeAboutOrder, { params: { number: o.number }, body: { body } });
      setText("");
      await load();
      end.current?.scrollIntoView({ block: "end", behavior: "smooth" });
    });
  };
  const right = (yes: boolean) =>
    run(async () => {
      await askApi(wasItAllRight, { params: { number: o.number }, body: { yes } });
      await load();
      setTalk((t) => t && { ...t, wasAllRight: yes });
    });

  const shop = w.shortShop(o.shop.name);
  const title = !talk
    ? "Write to us"
    : talk.about === "not_found"
      ? "They could not find your bag"
      : "Talking with us";
  const minutes = talk?.solvedAt
    ? Math.max(1, Math.round((Date.parse(talk.solvedAt) - Date.parse(talk.startedAt)) / 60_000))
    : null;
  const today = o.today;
  return (
    <Stack gap={[24, 32]}>
      <Top small={`${o.number}, ${coffeesOf(o.items)}`} title={title}>
        {talk
          ? null
          : `A person answers within ${w.workingHours(o.promises.answerHours)}, Monday to Friday, 9:00 am to 5:00 pm. ${shop} does not read this unless we ask them.`}
      </Top>
      {talk && talk.lines.length > 0 ? <Bubbles talk={talk} /> : null}
      {talk?.solvedAt ? (
        talk.wasAllRight === null ? (
          <Note
            kind="calm"
            title={
              minutes !== null && minutes < 60
                ? `Solved in ${w.numberWord(minutes)} ${minutes === 1 ? "minute" : "minutes"}`
                : "Solved"
            }
            live={false}
          >
            <span>Was everything all right in the end?</span>
            <div className="row" style={{ gap: 8, paddingTop: 8 }}>
              <Button look="second" small busy={busy} onClick={() => right(true)}>
                Yes
              </Button>
              <Button look="second" small busy={busy} onClick={() => right(false)}>
                Not really
              </Button>
            </div>
          </Note>
        ) : (
          <Text as="p" role="status">
            {talk.wasAllRight
              ? "Thank you. Good to know."
              : "Thank you for telling us. A person reads it now."}
          </Text>
        )
      ) : talk?.answerBy && talk.status === "open" ? (
        <Muted as="p">
          A person answers by {w.dayAndTime(talk.answerBy, talk.timeZone, today)}. We email you, so you can
          close this page.
        </Muted>
      ) : null}
      <form onSubmit={send} className="write">
        <Field
          label="Write to us"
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
      <div ref={end} />
    </Stack>
  );
}
