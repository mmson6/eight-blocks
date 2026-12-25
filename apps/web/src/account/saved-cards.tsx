"use client";

import { type AnswerOf, type listCards, removeCard } from "@hereabouts/contracts";
import { Button, Line, Lines, P } from "@hereabouts/ui";
import * as w from "@hereabouts/words";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { askApi } from "../browser/api";
import { useCall, Wrong } from "../browser/use-call";

type Card = AnswerOf<typeof listCards>["cards"][number];
const two = (n: number): string => String(n % 100).padStart(2, "0");

export function SavedCards({ cards }: { readonly cards: readonly Card[] }) {
  const router = useRouter();
  const { busy, wrong, run } = useCall();
  const [pressed, setPressed] = useState("");
  if (cards.length === 0) {
    return <P size={16}>None yet. Tick “Save for next time” when you pay, and the card stands here.</P>;
  }
  return (
    <>
      <Lines label="Your cards">
        {cards.map((c) => {
          const name = `${w.sentence(c.brand)} ending ${c.last4}`;
          return (
            <Line key={c.id} title={name} sub={`Expires ${two(c.endsMonth)}/${two(c.endsYear)}`}>
              <Button
                look="second"
                small
                busy={busy && pressed === c.id}
                aria-label={`Remove ${name}`}
                onClick={() => {
                  setPressed(c.id);
                  void run(async () => {
                    await askApi(removeCard, { params: { id: c.id } });
                    router.refresh();
                  });
                }}
              >
                Remove
              </Button>
            </Line>
          );
        })}
      </Lines>
      <Wrong>{wrong}</Wrong>
    </>
  );
}
