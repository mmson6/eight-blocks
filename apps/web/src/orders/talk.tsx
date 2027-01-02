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
export function OrderTalk({
  order: o,
  who,
  first,
}: {
  readonly order: Order;
  readonly who: Talk["with"];
  readonly first: Talk | null;
}) {
  const [talk, setTalk] = useState(first);
  const [text, setText] = useState("");
  const { busy, wrong, run } = useCall();
  const end = useRef<HTMLDivElement>(null);

  const load = useCallback(async () => {
    try {
      const next = await askApi(getTalk, { params: { number: o.number }, query: { with: who } });
      setTalk((now) => (JSON.stringify(now) === JSON.stringify(next) ? now : next));
    } catch (error) {
      // No conversation yet, or no signal. The next look finds out.
      if (!(error instanceof ApiError)) throw error;
    }
  }, [o.number, who]);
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
      await askApi(writeAboutOrder, { params: { number: o.number }, body: { body, with: who } });
      setText("");
      await load();
      end.current?.scrollIntoView({ block: "end", behavior: "smooth" });
    });
  };
  const right = (yes: boolean) =>
    run(async () => {
      await askApi(wasItAllRight, { params: { number: o.number }, body: { yes, with: who } });
      await load();
    });

  const title = !talk
    ? "Write to us"
    : who === "shop"
      ? w.lineFrom(o.shop.name)
      : talk.about === "not_found"
        ? "They could not find your bag"
        : "Talking with us";
  const under = talk && w.underTalk(talk);
  return (
    <Stack gap={[24, 32]}>
      <Top small={`${o.number}, ${coffeesOf(o.items)}`} title={title}>
        {talk && who === "us" ? null : w.whoReads({ with: who, shop: o.shop.name, ...o.promises })}
      </Top>
      {talk && talk.lines.length > 0 ? <Bubbles talk={talk} /> : null}
      {talk?.state.is === "solved" ? (
        <Note
          kind="calm"
          title={
            talk.state.inMinutes < 60
              ? `Solved in ${w.numberWord(talk.state.inMinutes)} ${talk.state.inMinutes === 1 ? "minute" : "minutes"}`
              : "Solved"
          }
          live={false}
        >
          <span>{under}</span>
          <div className="row" style={{ gap: 8, paddingTop: 8 }}>
            <Button look="second" small busy={busy} onClick={() => right(true)}>
              Yes
            </Button>
            <Button look="second" small busy={busy} onClick={() => right(false)}>
              Not really
            </Button>
          </div>
        </Note>
      ) : talk?.state.is === "all_right" ? (
        <Text as="p" role="status">
          {under}
        </Text>
      ) : under ? (
        <Muted as="p">{under}</Muted>
      ) : null}
      <form onSubmit={send} className="write">
        <Field
          label={who === "shop" ? "Write back" : "Write to us"}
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
