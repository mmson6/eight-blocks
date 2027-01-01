"use client";

import { answerLetter, finishLetter, type OpenLetter } from "@eightblocks/contracts";
import {
  Button,
  ButtonLink,
  Field,
  Inline,
  Muted,
  Panel,
  Row,
  Select,
  SmallTitle,
  Stack,
  Text,
  TextArea,
  Title,
} from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import { useRouter } from "next/navigation";
import { type FormEvent, useState } from "react";
import { askApi } from "../browser/api";
import { useCall, Wrong } from "../browser/use-call";
import { paths } from "../paths";

/** One letter: every line, what we need to know, and our answer (Web 10.21). */
export function LetterPage({ letter: l }: { readonly letter: OpenLetter }) {
  return (
    <Stack gap={20}>
      <Row between wrap gap={12}>
        <Title>{l.name || "No name"}</Title>
        {l.customerId ? (
          <Inline to={paths.admin(`customers/${l.customerId}`)}>{l.email ?? "Everything about them"}</Inline>
        ) : l.email ? (
          <Muted>{l.email}</Muted>
        ) : null}
      </Row>
      <Said letter={l} />
      <KnowFirst letter={l} />
      {l.kind === "talk" ? <Answer key={l.lines.length} letter={l} /> : <Settle letter={l} />}
    </Stack>
  );
}

const Said = ({ letter: l }: { readonly letter: OpenLetter }) => (
  <Stack gap={12} as="section" aria-label="What was written">
    {l.about && l.kind !== "talk" ? (
      <Text strong>{(l.kind === "concern" ? w.CONCERNS : w.PAGE_REPORTS)[l.about] ?? l.about}</Text>
    ) : null}
    {l.lines.length === 0 ? <Muted>They wrote nothing with it.</Muted> : null}
    {l.lines.map((line) => (
      <Panel key={`${line.at}${line.author}`}>
        <Stack gap={6}>
          <Text strong size={15}>
            {
              { customer: l.name || "The customer", us: "We", roastery: l.shop?.name ?? "The shop" }[
                line.author
              ]
            }
          </Text>
          <Text as="p" size={17} className="letter-text">
            {w.talkLine(line.body, w.shortShop(l.shop?.name ?? ""))}
          </Text>
          <Muted size={14}>{w.lately(line.at, l.timeZone, l.today)}</Muted>
        </Stack>
      </Panel>
    ))}
  </Stack>
);

const KnowFirst = ({ letter: l }: { readonly letter: OpenLetter }) =>
  l.knows.length === 0 ? null : (
    <Panel>
      <Stack gap={6}>
        <SmallTitle as="h3">What you need to know</SmallTitle>
        {l.knows.map((k) => (
          <Muted key={k.number} as="p" size={16}>
            {l.knows.length > 1 || !l.number ? `${k.number}: ` : ""}
            {w.knowFirst(k, l.timeZone, l.today)}
          </Muted>
        ))}
      </Stack>
    </Panel>
  );

function Answer({ letter: l }: { readonly letter: OpenLetter }) {
  const router = useRouter();
  const [body, setBody] = useState("");
  const [from, setFrom] = useState("");
  const { busy, wrong, setWrong, run } = useCall();
  const order = l.knows.find((k) => k.number === l.number) ?? (l.knows.length === 1 ? l.knows[0] : undefined);
  const take = (id: string) => {
    setFrom(id);
    const ready = l.answers.find((a) => a.id === id);
    if (ready) setBody(w.fillAnswer(ready.body, l, order));
  };
  const send = (close: boolean) => {
    const gaps = w.gapsIn(body);
    if (!body.trim()) return setWrong("There is nothing to send yet.");
    if (gaps.length > 0) return setWrong(`Fill in ${w.list(gaps)} first. We do not know it from here.`);
    void run(async (key) => {
      await askApi(
        answerLetter,
        { params: { id: l.id }, body: { body, close, ...(from ? { from } : {}) } },
        { key },
      );
      router.refresh();
    });
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    send(false);
  };
  return (
    <form onSubmit={submit} noValidate className="stack" style={{ gap: 16 }}>
      {l.answers.length > 0 ? (
        <Select
          label="Start from a ready answer"
          value={from}
          onChange={(e) => take(e.target.value)}
          options={[
            { value: "", label: "Write it yourself" },
            ...l.answers.map((a) => ({ value: a.id, label: a.about })),
          ]}
        />
      ) : null}
      <TextArea
        label="Your answer"
        help={l.email ? "They get it by email, too." : "They read it in their account."}
        rows={7}
        maxLength={4000}
        value={body}
        onChange={(e) => setBody(e.target.value)}
      />
      <Wrong>{wrong}</Wrong>
      <Row gap={10} wrap>
        <Button type="submit" busy={busy}>
          Send
        </Button>
        <Button look="second" busy={busy} onClick={() => send(true)}>
          Send, and it is settled
        </Button>
        {l.number ? (
          <ButtonLink look="second" to={paths.admin(`orders/${l.number}`)}>
            Open the order
          </ButtonLink>
        ) : null}
      </Row>
    </form>
  );
}

/** A report about a page, or a concern about a shop: what one of us did, and an answer for whoever wrote. */
function Settle({ letter: l }: { readonly letter: OpenLetter }) {
  const router = useRouter();
  const [outcome, setOutcome] = useState("");
  const [answer, setAnswer] = useState("");
  const { busy, wrong, setWrong, run } = useCall();
  const { kind } = l;
  const link = l.listing
    ? { to: paths.admin(`listings/${l.listing.slug}`), words: "Open the listing" }
    : l.shop
      ? { to: paths.admin(`roasteries/${l.shop.slug}`), words: "Open the roastery" }
      : null;
  const open = link && (
    <ButtonLink look="second" to={link.to}>
      {link.words}
    </ButtonLink>
  );
  if (l.state.is !== "open" || kind === "talk") return open ? <div>{open}</div> : null;
  const send = (event: FormEvent) => {
    event.preventDefault();
    if (outcome.trim().length < 2) return setWrong("Write what you did, in one line.");
    void run(async () => {
      await askApi(finishLetter, {
        params: { kind, id: l.id },
        body: { outcome, ...(answer.trim() ? { answer } : {}) },
      });
      router.refresh();
    });
  };
  return (
    <form onSubmit={send} noValidate className="stack" style={{ gap: 16 }}>
      <Field
        label="What you did"
        help="One line for the log."
        maxLength={500}
        value={outcome}
        onChange={(e) => setOutcome(e.target.value)}
      />
      {l.email ? (
        <TextArea
          label="Your answer"
          optional
          help={
            kind === "listing"
              ? `Goes to ${l.email}. Without one they read that the page is right now.`
              : `Goes to ${l.email}.`
          }
          rows={5}
          maxLength={4000}
          value={answer}
          onChange={(e) => setAnswer(e.target.value)}
        />
      ) : (
        <Muted>They left no email, so there is nobody to answer.</Muted>
      )}
      <Wrong>{wrong}</Wrong>
      <Row gap={10} wrap>
        <Button type="submit" busy={busy}>
          Settled
        </Button>
        {open}
      </Row>
    </form>
  );
}
