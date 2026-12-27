"use client";

import { type AnswerOf, findRoastery } from "@eightblocks/contracts";
import {
  ButtonLink,
  Field,
  Inline,
  Lined,
  Muted,
  P,
  Row,
  SmallTitle,
  Stack,
  State,
  Text,
  ToolTitle,
} from "@eightblocks/ui";
import { useEffect, useRef, useState } from "react";
import { askApi } from "../browser/api";
import { paths } from "../paths";

type Found = AnswerOf<typeof findRoastery>["found"];
const WAIT_MS = 220;

/** Every roastery has a page here already, also one that never heard of us (Web 6.3). */
export function FindRoastery({
  city,
  first,
  found: foundFirst,
}: {
  readonly city: string;
  readonly first: string;
  readonly found: Found;
}) {
  const [q, setQ] = useState(first);
  const [found, setFound] = useState<Found>(foundFirst);
  const [asked, setAsked] = useState(first);
  const [wrong, setWrong] = useState("");
  const newest = useRef(first);

  useEffect(() => {
    const words = q.trim();
    if (words === asked) return;
    newest.current = words;
    const timer = setTimeout(async () => {
      const answer =
        words.length < 2
          ? { found: [] }
          : await askApi(findRoastery, { query: { q: words } }).catch(() => null);
      // An answer to older words comes too late.
      if (newest.current !== words) return;
      setWrong(answer ? "" : "We cannot reach our server. Change a letter and we look again.");
      if (!answer) return;
      setFound(answer.found);
      setAsked(words);
      window.history.replaceState(null, "", paths.claim("", "", { q: words }));
    }, WAIT_MS);
    return () => clearTimeout(timer);
  }, [q, asked]);

  return (
    <Stack gap={[20, 28]}>
      <Stack gap={8}>
        <ToolTitle>Find your roastery</ToolTitle>
        <P>Every roaster in {city} already has a page here with public information.</P>
      </Stack>
      <form action={paths.claim()} method="get" onSubmit={(e) => e.preventDefault()}>
        <Field
          label="Roastery name"
          name="q"
          type="search"
          autoComplete="organization"
          maxLength={80}
          value={q}
          onChange={(e) => setQ(e.target.value)}
          wrong={wrong}
        />
      </form>
      <div aria-live="polite" className="stack" style={{ gap: 20 }}>
        {found.map((f) => (
          <Lined key={f.slug} className="lined--stack">
            <Row between align="top" gap={12}>
              <Stack gap={2}>
                <SmallTitle as="h2">{f.name}</SmallTitle>
                {f.address ? <Muted>{f.address}</Muted> : null}
                {f.website ? (
                  <Muted size={14} className="t--break">
                    {f.website.replace(/^https?:\/\//, "").replace(/\/$/, "")}
                  </Muted>
                ) : null}
              </Stack>
              {f.hasOwner ? <State tone="on">Has an owner</State> : <State>Not claimed yet</State>}
            </Row>
            <div style={{ paddingTop: 8 }}>
              <ButtonLink
                full="phone"
                to={paths.claim(f.slug)}
                {...(f.hasOwner ? { look: "second" as const } : {})}
                label={f.hasOwner ? `I work there, or it is mine: ${f.name}` : `This is mine: ${f.name}`}
              >
                {f.hasOwner ? "I work there, or it is mine" : "This is mine"}
              </ButtonLink>
            </div>
          </Lined>
        ))}
        {asked.length >= 2 && found.length === 0 ? (
          <Text as="p">We found nothing for “{asked}”. Try the street, or the address of the website.</Text>
        ) : null}
      </div>
      <Lined>
        <Row between gap={16}>
          <Stack>
            <Text strong>Not listed?</Text>
            <Muted>Add your roastery. We check it within a day.</Muted>
          </Stack>
          <ButtonLink
            look="second"
            small
            to={paths.claim("add")}
            label="Add it: a roastery that is not listed"
          >
            Add it
          </ButtonLink>
        </Row>
      </Lined>
      <Muted>
        Roasting at home? <Inline to={paths.claim("home")}>Read this first</Inline>
      </Muted>
    </Stack>
  );
}
