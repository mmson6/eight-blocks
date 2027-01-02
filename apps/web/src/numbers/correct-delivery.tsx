"use client";

import { correctArrived } from "@eightblocks/contracts";
import { Button, Field, Muted, Sheet, Stack } from "@eightblocks/ui";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { askApi } from "../browser/api";
import { useCall, Wrong } from "../browser/use-call";
import { centsOf, inField, poundsOf } from "./typed";

/** A delivery was typed wrong: its weight, or what a pound cost. Every number since then follows. */
export function CorrectDelivery({
  shop,
  delivery: d,
  name,
}: {
  readonly shop: string;
  readonly delivery: { readonly id: string; readonly pounds: number; readonly centsPerLb: number };
  /** "Guji, Apr 6" */
  readonly name: string;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [weight, setWeight] = useState(String(d.pounds));
  const [price, setPrice] = useState(inField(d.centsPerLb));
  const { busy, wrong, setWrong, run } = useCall();
  const save = () => {
    const pounds = poundsOf(weight);
    const centsPerLb = centsOf(price);
    if (pounds === null || pounds <= 0) return setWrong("Type a weight, like 198, or 90 kg.");
    if (centsPerLb === null || centsPerLb < 1) return setWrong("Type what a pound cost, like $7.40.");
    void run(async () => {
      await askApi(correctArrived, {
        params: { shop, id: d.id },
        body: { pounds, centsPerLb, deliveryCents: 0 },
      });
      setOpen(false);
      router.refresh();
    });
  };
  return (
    <>
      <Button look="second" small aria-label={`Correct ${name}`} onClick={() => setOpen(true)}>
        Correct
      </Button>
      {open ? (
        <Sheet title={`What is right for ${name}?`} onClose={() => setOpen(false)} width={480}>
          <form
            noValidate
            className="stack"
            style={{ gap: 16 }}
            onSubmit={(e) => {
              e.preventDefault();
              save();
            }}
          >
            <Field
              label="Weight"
              help="In pounds. You can also write 90 kg"
              inputMode="decimal"
              value={weight}
              onChange={(e) => {
                setWeight(e.target.value);
                setWrong("");
              }}
            />
            <Field
              label="What a pound cost, with the delivery in it"
              inputMode="decimal"
              value={price}
              onChange={(e) => {
                setPrice(e.target.value);
                setWrong("");
              }}
            />
            <Stack gap={10}>
              <Wrong>{wrong}</Wrong>
              <Button type="submit" full busy={busy}>
                Save
              </Button>
              <Muted size={14}>What a bag cost you is worked out anew, from that day on.</Muted>
            </Stack>
          </form>
        </Sheet>
      ) : null}
    </>
  );
}
