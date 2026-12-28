"use client";

import { fixMistake, type MistakesPage, type OurMistake } from "@eightblocks/contracts";
import { Button, Line, Lines, Muted, P, Stack, Title } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { askApi } from "../browser/api";
import { useCall, Wrong } from "../browser/use-call";

const WHERE: Readonly<Record<OurMistake["side"], string>> = {
  api: "The API",
  worker: "The worker",
  website: "The website, while it made the page",
  browser: "In the visitor’s browser",
  app: "In our app",
};

/** Where and what, how often, and the word that finds the rest in the log. */
export function MistakeList({ page: p }: { readonly page: MistakesPage }) {
  const router = useRouter();
  const { busy, wrong, run } = useCall();
  const [pressed, setPressed] = useState("");
  const open = p.mistakes.filter((m) => !m.fixedAt);
  const fixed = p.mistakes.filter((m) => m.fixedAt);
  const at = (day: string) => w.latelyInText(day, p.timeZone, p.today);
  const says = (m: OurMistake) => (
    <>
      <span className="long-words">{m.said}</span>
      <br />
      {[
        `${WHERE[m.side]}${m.device ? `, ${m.device}` : ""}`,
        m.times === 1
          ? `once, ${at(m.lastAt)}`
          : `${w.count(m.times, "time")}, first ${at(m.firstAt)}, last ${at(m.lastAt)}`,
        m.trace ? `look for ${m.trace} in the log` : "",
        m.fixedAt ? `fixed ${at(m.fixedAt)}` : "",
      ]
        .filter(Boolean)
        .join(" · ")}
    </>
  );
  const fix = (m: OurMistake) => {
    setPressed(m.id);
    void run(async () => {
      await askApi(fixMistake, { params: { id: m.id } });
      router.refresh();
    });
  };
  if (p.mistakes.length === 0) return <P size={17}>Nothing. That is how it should be.</P>;
  return (
    <Stack gap={[32, 44]}>
      <Stack gap={10} as="section">
        <Title>Open</Title>
        {open.length === 0 ? (
          <P size={16}>Nothing is open.</P>
        ) : (
          <Lines label="Open">
            {open.map((m) => (
              <Line key={m.id} below title={<span className="long-words">{m.place}</span>} sub={says(m)}>
                <Button
                  look="second"
                  small
                  busy={busy && pressed === m.id}
                  aria-label={`It is fixed: ${m.place}`}
                  onClick={() => fix(m)}
                >
                  It is fixed
                </Button>
              </Line>
            ))}
          </Lines>
        )}
        <Wrong>{wrong}</Wrong>
        <Muted as="p" size={14}>
          The word at the end of a line finds everything else about it in the log of our servers, which goes
          back one week. If something comes back after you called it fixed, you hear of it again.
        </Muted>
      </Stack>
      {fixed.length > 0 ? (
        <Stack gap={10} as="section">
          <Title>Fixed</Title>
          <Lines label="Fixed">
            {fixed.map((m) => (
              <Line key={m.id} title={<span className="long-words">{m.place}</span>} sub={says(m)} />
            ))}
          </Lines>
        </Stack>
      ) : null}
    </Stack>
  );
}
