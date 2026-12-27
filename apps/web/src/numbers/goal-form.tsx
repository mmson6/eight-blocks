"use client";

import { setGoal } from "@eightblocks/contracts";
import { Button, Field, Row, Sheet, Stack } from "@eightblocks/ui";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { askApi } from "../browser/api";
import { useCall, Wrong } from "../browser/use-call";
import { centsOf, inField } from "./typed";

/** One number at a time (Web 15.10). */
export function GoalForm({
  shop,
  today,
  goal,
  suggest,
}: {
  readonly shop: string;
  readonly today: string;
  readonly goal: { readonly cents: number; readonly by: string } | null;
  /** A little over what is kept now, for the empty field. */
  readonly suggest: string;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [amount, setAmount] = useState(inField(goal?.cents));
  const [by, setBy] = useState(goal?.by ?? "");
  const [tried, setTried] = useState(false);
  const { busy, wrong, run } = useCall();
  const cents = centsOf(amount);
  const amountWrong = cents === null || cents < 100 ? "Type an amount, like $1,200." : null;
  const byWrong = by <= today ? "Choose a day that is still to come." : null;
  const save = (body: { goal: { cents: number; by: string } | null }) =>
    run(async () => {
      await askApi(setGoal, { params: { shop }, body });
      setOpen(false);
      router.refresh();
    });
  return (
    <>
      <Button look={goal ? "second" : "main"} small={goal !== null} onClick={() => setOpen(true)}>
        {goal ? "Change the goal" : "Set a goal"}
      </Button>
      {open ? (
        <Sheet title="Your goal" onClose={() => setOpen(false)} width={480}>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              setTried(true);
              if (cents === null || amountWrong || byWrong) return;
              void save({ goal: { cents, by } });
            }}
          >
            <Stack gap={18}>
              <Field
                label="What you want to keep in a week"
                inputMode="decimal"
                placeholder={suggest}
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                wrong={tried ? amountWrong : null}
              />
              <Field
                label="By"
                type="date"
                min={today}
                value={by}
                onChange={(e) => setBy(e.target.value)}
                wrong={tried ? byWrong : null}
              />
              <Wrong>{wrong}</Wrong>
              <Row gap={10} wrap>
                <Button type="submit" busy={busy}>
                  Save
                </Button>
                {goal ? (
                  <Button look="second" busy={busy} onClick={() => void save({ goal: null })}>
                    No goal any more
                  </Button>
                ) : null}
              </Row>
            </Stack>
          </form>
        </Sheet>
      ) : null}
    </>
  );
}
