"use client";

import { answerStep, type RegularPage } from "@eightblocks/contracts";
import { Button } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import { useRouter } from "next/navigation";
import { askApi } from "../browser/api";
import { useCall, Wrong } from "../browser/use-call";
import { Todo, Todos } from "./todo";

type Look = RegularPage["look"][number];

/** A bill that jumped, and one that comes once a year (Web 17.4). An answer keeps it away. */
export function WorthALook({
  shop,
  look,
  mayAnswer,
}: {
  readonly shop: string;
  readonly look: readonly Look[];
  readonly mayAnswer: boolean;
}) {
  const router = useRouter();
  const { busy, wrong, run } = useCall();
  if (look.length === 0) return null;
  const answer = (l: Look, remindOn?: string) =>
    run(async () => {
      await askApi(answerStep, {
        params: { shop },
        body: {
          kind: l.kind,
          about: l.about,
          answer: "not_now",
          ...(remindOn ? { showAgainOn: remindOn } : {}),
        },
      });
      router.refresh();
    });
  return (
    <Todos title="Worth a look">
      {look.map((l) => (
        <Todo
          key={`${l.kind} ${l.about}`}
          title={
            l.kind === "bill_jumped"
              ? `${l.name} went ${l.percent > 0 ? "up" : "down"} by ${Math.abs(l.percent)}%`
              : `${l.name} comes on ${w.monthDay(l.on)}`
          }
          text={
            l.kind === "bill_jumped"
              ? `${w.whole(l.cents)} on ${w.monthDay(l.on)}, ${w.whole(l.usual)} on average. A bill that jumps counts with the average of its last twelve.`
              : `${w.whole(l.cents)} at once. Ask for a second offer two months before, it is the only time you can change.`
          }
        >
          {!mayAnswer ? null : l.kind === "renewal" && l.remindOn ? (
            <Button look="second" small busy={busy} onClick={() => void answer(l, l.remindOn)}>
              Remind me in {w.monthName(l.remindOn)}
            </Button>
          ) : (
            <Button
              look="second"
              small
              busy={busy}
              aria-label={`Fine: ${l.name}`}
              onClick={() => void answer(l)}
            >
              Fine
            </Button>
          )}
        </Todo>
      ))}
      {wrong ? (
        <li>
          <Wrong>{wrong}</Wrong>
        </li>
      ) : null}
    </Todos>
  );
}
