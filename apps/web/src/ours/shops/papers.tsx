"use client";

import { decidePaper, type OurShopPage, type PaperNow } from "@eightblocks/contracts";
import { Button, Field, Muted, Note, Row, Select, Stack, State, Text, Title } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { askApi } from "../../browser/api";
import { useCall, Wrong } from "../../browser/use-call";
import { AskWhy } from "../ask-why";

type Paper = OurShopPage["papers"][number];
const SETTLED = "Somebody has decided it already. Load the page again.";

/** The papers of a shop: what waits for our look, and what we have looked at. */
export function Papers({ page: p }: { readonly page: OurShopPage }) {
  const waiting = p.papers.flatMap((x) => (x.state.is === "waits" ? { ...x, typed: x.state.until } : []));
  const others = p.papers.filter((x) => x.state.is !== "waits");
  return (
    <Stack gap={14} as="section">
      <Title>Papers</Title>
      {p.papers.length === 0 ? <Muted>Nothing has come yet.</Muted> : null}
      {waiting.map((x) => (
        <PaperToCheck key={x.id} paper={x} typed={x.typed} />
      ))}
      {others.length > 0 ? (
        <ul className="plain-list stack" style={{ gap: 10 }}>
          {others.map((x) => (
            <li key={x.id}>
              <Text>
                <Open paper={x} />, number {x.number}.{" "}
                <State {...(x.state.is === "counts" ? { tone: "good" as const } : {})}>
                  {w.say(STANDS, x.state)}
                </State>
              </Text>
              {x.state.is === "refused" && x.state.note ? (
                <Muted as="p" size={14}>
                  We told them: “{x.state.note}”
                </Muted>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
    </Stack>
  );
}
const STANDS: w.Says<PaperNow, [], string> = {
  waits: () => "Waits for us",
  counts: ({ until }) => (until ? `Valid until ${w.monthDayYear(until)}` : "Checked, without an end"),
  ran_out: ({ until }) => `Ended ${w.monthDayYear(until)}`,
  refused: () => "Not taken",
};

const Open = ({ paper: x }: { readonly paper: Paper }) => (
  <a className="inline" href={x.url} target="_blank" rel="noopener">
    {w.PAPER_KINDS[x.kind] ?? x.kind}
    {x.isPdf ? ", PDF" : ""}
  </a>
);

/** One of us compares name, address and day. What the paper really is goes before what they chose. */
function PaperToCheck({ paper: x, typed }: { readonly paper: Paper; readonly typed: string | null }) {
  const router = useRouter();
  const [kind, setKind] = useState<Paper["kind"]>(x.kind);
  const [until, setUntil] = useState(typed ?? "");
  const [saysNo, setSaysNo] = useState(false);
  const { busy, wrong, setWrong, run } = useCall();
  const yes = () => {
    if (until && !/^\d{4}-\d{2}-\d{2}$/.test(until)) return setWrong("Choose the last day.");
    void run(
      async () => {
        await askApi(decidePaper, { params: { id: x.id }, body: { yes: true, kind, until: until || null } });
        router.refresh();
      },
      () => SETTLED,
    );
  };
  return (
    <Note kind="look" title="A paper to look at" live={false}>
      <Stack gap={14}>
        <Text>
          <Open paper={x} />, number {x.number}, sent {w.monthDay(x.sentOn)}. Its name and address have to
          match the shop.
        </Text>
        <Row gap={14} wrap align="top">
          <Select
            label="What it is"
            value={kind}
            onChange={(e) => setKind(e.target.value as Paper["kind"])}
            options={Object.entries(w.PAPER_KINDS).map(([value, label]) => ({ value, label }))}
          />
          <Field
            label="Valid until"
            type="date"
            help="Empty: the paper names no end"
            value={until}
            onChange={(e) => setUntil(e.target.value)}
          />
        </Row>
        <Row gap={10} wrap>
          <Button small busy={busy} onClick={yes}>
            It is right
          </Button>
          <Button small look="second" onClick={() => setSaysNo(true)}>
            Not this one
          </Button>
        </Row>
        <Wrong>{wrong}</Wrong>
      </Stack>
      {saysNo ? (
        <AskWhy
          title="Not this one"
          text="The owner reads this in an email, and sends another one."
          label="What they read"
          help="Say what does not match, or what we cannot read."
          long
          ready={w.paperDoesNotFit(kind)}
          button="Send the no"
          onClose={() => setSaysNo(false)}
          send={async (note) => {
            await askApi(decidePaper, { params: { id: x.id }, body: { yes: false, note } });
            router.refresh();
          }}
          says={() => SETTLED}
        />
      ) : null}
    </Note>
  );
}
