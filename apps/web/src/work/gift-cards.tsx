"use client";

import type { AnswerOf, GiftCard, getGiftCards } from "@eightblocks/contracts";
import { Button, Choices, Icon, Muted, Panel, Row, Split, Stack } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import { useState } from "react";
import { LogoPicture } from "../frames/logo";

function Card({ card: c, shop }: { readonly card: GiftCard; readonly shop: string }) {
  return (
    <div className="gift-card">
      <p className="gift-card__note">{c.note ?? `Coffee for you, ${w.firstName(c.to)}.`}</p>
      <p className="gift-card__from">{c.from}</p>
      <p className="gift-card__coffee">
        {c.coffee}, {c.roastedOn ? `roasted ${w.day(c.roastedOn)} ` : ""}by {shop}.
        {c.best ? ` It tastes best ${w.monthDay(c.best.from)} to ${w.monthDay(c.best.until)}.` : ""}
      </p>
      <p className="gift-card__logo">
        <LogoPicture height={15} />
      </p>
    </div>
  );
}

/** The cards that go into the boxes of gifts (Web 12.9): the note, who it is from, the coffee. No price. */
export function GiftCards({ all }: { readonly all: AnswerOf<typeof getGiftCards> }) {
  const [paper, setPaper] = useState<"letter" | "label">("letter");
  const [sample] = all.cards;
  if (!sample) return null;
  return (
    <>
      <style>
        {paper === "label" ? "@page { size: 4in 6in; margin: 0; }" : "@page { size: letter; margin: 0; }"}
      </style>
      <Split
        width={320}
        gap={[24, 56]}
        side={
          <Panel>
            <Choices
              name="paper"
              legend="Paper"
              value={paper}
              onChange={setPaper}
              options={[
                { value: "letter", title: "A letter sheet", detail: "Four cards, cut them apart" },
                { value: "label", title: "The label printer", detail: "One card, 4 × 6 inches" },
              ]}
            />
          </Panel>
        }
      >
        <Stack gap={[24, 32]}>
          <div className="sticker-stage">
            <Card card={sample} shop={all.shop} />
          </div>
          <Muted as="p">
            Put the card on top, and nothing with a price in the box. {w.firstName(sample.from)} paid it, and{" "}
            {w.firstName(sample.to)} opens it.
          </Muted>
          <Row gap={12} wrap>
            <Button full="phone" onClick={() => window.print()}>
              <Icon name="print" size={18} />
              Print {w.count(all.cards.length, "card")}
            </Button>
          </Row>
        </Stack>
      </Split>
      <div className={`card-sheet print-part card-sheet--${paper}`} aria-hidden="true">
        {all.cards.map((c) => (
          <Card key={c.number} card={c} shop={all.shop} />
        ))}
      </div>
    </>
  );
}
