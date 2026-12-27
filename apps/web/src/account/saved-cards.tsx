"use client";

import { type AnswerOf, type listCards, removeCard } from "@eightblocks/contracts";
import { Button, Icon, Line, Lines, Muted, P, Sheet, Stack } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { askApi } from "../browser/api";
import { useCall, Wrong } from "../browser/use-call";
import type { CardSettings } from "../checkout/card-fields";
import { useNewCard } from "../checkout/new-card";

type Card = AnswerOf<typeof listCards>["cards"][number];
const two = (n: number): string => String(n % 100).padStart(2, "0");

export function SavedCards({
  cards,
  payment,
}: {
  readonly cards: readonly Card[];
  readonly payment: CardSettings;
}) {
  const router = useRouter();
  const { busy, wrong, run } = useCall();
  const [pressed, setPressed] = useState("");
  const [adds, setAdds] = useState(false);
  const add = (
    <div>
      <Button look="second" small onClick={() => setAdds(true)}>
        <Icon name="plus" size={18} />
        Add a card
      </Button>
      {adds ? <AddCard payment={payment} onClose={() => setAdds(false)} /> : null}
    </div>
  );
  if (cards.length === 0) {
    return (
      <>
        <P size={16}>None yet. Tick “Save for next time” when you pay, and the card stands here.</P>
        {add}
      </>
    );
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
                  void run(
                    async () => {
                      await askApi(removeCard, { params: { id: c.id } });
                      router.refresh();
                    },
                    (error) =>
                      (error.details as { why?: string }).why === "regular"
                        ? "A regular order is paid with this card. Pick another card there first, then you can remove this one."
                        : null,
                  );
                }}
              >
                Remove
              </Button>
            </Line>
          );
        })}
      </Lines>
      <Wrong>{wrong}</Wrong>
      {add}
    </>
  );
}

function AddCard({ payment, onClose }: { readonly payment: CardSettings; readonly onClose: () => void }) {
  const router = useRouter();
  const { busy, wrong, setWrong, run } = useCall();
  const { fields, keep } = useNewCard(payment);
  const save = () =>
    void run(async (key) => {
      const made = await keep(key);
      if ("wrong" in made) return setWrong(made.wrong);
      onClose();
      router.refresh();
    });
  return (
    <Sheet title="Add a card" onClose={onClose}>
      {fields}
      <Wrong>{wrong}</Wrong>
      <Stack gap={10}>
        <Button full busy={busy} onClick={save}>
          Keep this card
        </Button>
        <Muted size={14}>Nothing is charged now. You pick it when you pay.</Muted>
      </Stack>
    </Sheet>
  );
}
