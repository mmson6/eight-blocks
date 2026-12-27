"use client";

import { type GreenOrderPage, greenOrdered } from "@eightblocks/contracts";
import { Button, ButtonLink, Field, Muted, Row, SmallTitle, Stack, Stepper, TextArea } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { askApi } from "../browser/api";
import { useCall, Wrong } from "../browser/use-call";
import { paths } from "../paths";
import { CopyButton } from "../setup/copy-button";

type Line = Pick<GreenOrderPage["lines"][number], "lotId" | "word" | "bags">;

/** How many bags of each. Every sum on the page is worked out again for it. */
export function BagsOfOrder({
  shop,
  lot,
  lines,
}: {
  readonly shop: string;
  readonly lot: string;
  readonly lines: readonly Line[];
}) {
  const router = useRouter();
  const [bags, setBags] = useState<Readonly<Record<string, number>>>(() =>
    Object.fromEntries(lines.map((l) => [l.lotId, l.bags])),
  );
  const [waits, start] = useTransition();
  const set = (id: string, n: number) => {
    const next = { ...bags, [id]: n };
    setBags(next);
    start(() =>
      router.replace(
        paths.shop(shop, "ahead/green/order", {
          lot,
          bags: lines.map((l) => `${l.lotId}:${next[l.lotId]}`).join(","),
        }),
        { scroll: false },
      ),
    );
  };
  return (
    <Stack gap={10} aria-busy={waits || undefined}>
      {lines.map((l) => (
        <Row key={l.lotId} gap={12} between>
          <Muted>{lines.length > 1 ? `Bags of ${l.word}` : "Bags"}</Muted>
          <Stepper
            label={`Bags of ${l.word}`}
            value={bags[l.lotId] ?? l.bags}
            min={1}
            max={60}
            onChange={(n) => set(l.lotId, n)}
          />
        </Row>
      ))}
    </Stack>
  );
}

/** The email to the importer. The shop sends it itself, we never order in its name. */
export function OrderMail({
  to,
  name,
  subject,
  text,
}: {
  readonly to: string | null;
  readonly name: string;
  readonly subject: string;
  readonly text: string;
}) {
  const [address, setAddress] = useState(to ?? "");
  const [body, setBody] = useState(text);
  const mail = `mailto:${encodeURIComponent(address.trim()).replace("%40", "@")}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
  return (
    <Stack gap={12} as="section">
      <SmallTitle>The email to {name}</SmallTitle>
      <Field
        label="To"
        type="email"
        autoComplete="off"
        value={address}
        onChange={(e) => setAddress(e.target.value)}
      />
      <TextArea label="Text" rows={11} value={body} onChange={(e) => setBody(e.target.value)} />
      <Row gap={10} wrap>
        <CopyButton text={body}>Copy the text</CopyButton>
        <ButtonLink look="second" small to={mail}>
          Open in my mail app
        </ButtonLink>
      </Row>
      <Muted size={14}>You send it yourself. We never order in your name.</Muted>
    </Stack>
  );
}

/** "I ordered it." From now on it stands under "On its way". */
export function IOrderedIt({
  shop,
  lines,
  arrives,
}: {
  readonly shop: string;
  readonly lines: readonly Line[];
  readonly arrives: string;
}) {
  const router = useRouter();
  const { busy, wrong, run } = useCall();
  return (
    <Stack gap={12}>
      <Button
        full
        busy={busy}
        onClick={() =>
          void run(async (key) => {
            await askApi(
              greenOrdered,
              {
                params: { shop },
                body: { lines: lines.map((l) => ({ lotId: l.lotId, bags: l.bags })), arrives },
              },
              { key },
            );
            router.push(paths.shop(shop, "ahead/green"));
            router.refresh();
          })
        }
      >
        I ordered it
      </Button>
      <Muted size={14}>
        Then it stands under “On its way”, and we expect it on {w.monthDay(arrives)}. Tell us when it came.
      </Muted>
      <Wrong>{wrong}</Wrong>
    </Stack>
  );
}
