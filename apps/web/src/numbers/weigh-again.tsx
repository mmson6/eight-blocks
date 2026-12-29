"use client";

import { type BatchPage, changeBatch } from "@eightblocks/contracts";
import { Button, Choices, Field, Grid, Muted, Row, Stack, TextArea } from "@eightblocks/ui";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { askApi } from "../browser/api";
import { useCall, Wrong } from "../browser/use-call";
import { poundsOf } from "./typed";

type Why = NonNullable<BatchPage["because"]> | "none";

/** Weighed wrong, or lost for a reason. What stood there before stays readable (roasters 4.5, 4.20). */
export function WeighAgain({ shop, batch: b }: { readonly shop: string; readonly batch: BatchPage }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [green, setGreen] = useState(String(b.greenLb));
  const [roasted, setRoasted] = useState(String(b.roastedLb));
  const [why, setWhy] = useState<Why>(b.because ?? "none");
  const [note, setNote] = useState(b.note ?? "");
  const { busy, wrong, setWrong, run } = useCall();
  if (!open)
    return (
      <Row>
        <Button look="second" onClick={() => setOpen(true)}>
          {b.mayWeighAgain ? "Weigh it again, or say why" : "Say why"}
        </Button>
      </Row>
    );
  const save = () => {
    const into = poundsOf(green);
    const out = poundsOf(roasted);
    if (b.mayWeighAgain) {
      if (into === null || into <= 0 || out === null || out <= 0)
        return setWrong("Type both weights, like 4.70 and 4.13.");
      if (out > into) return setWrong("More came out than went in. Please check both.");
    }
    void run(
      async () => {
        await askApi(changeBatch, {
          params: { shop, id: b.id },
          body: {
            ...(b.mayWeighAgain && into !== null && out !== null
              ? {
                  ...(into === b.greenLb ? {} : { greenLb: into }),
                  ...(out === b.roastedLb ? {} : { roastedLb: out }),
                }
              : {}),
            because: why === "none" ? null : why,
            note: note.trim(),
          },
        });
        setOpen(false);
        router.refresh();
      },
      (error) =>
        error.code === "not_yours"
          ? "After the evening only whoever leads the shop can weigh it again."
          : null,
    );
  };
  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
    >
      <Stack gap={18}>
        {b.mayWeighAgain ? (
          <Grid cols={2} gap={14}>
            <Field
              label="Green in"
              help="In pounds, or like 2.13 kg"
              inputMode="decimal"
              value={green}
              onChange={(e) => {
                setGreen(e.target.value);
                setWrong("");
              }}
            />
            <Field
              label="Roasted out"
              inputMode="decimal"
              value={roasted}
              onChange={(e) => {
                setRoasted(e.target.value);
                setWrong("");
              }}
            />
          </Grid>
        ) : (
          <Muted as="p">The day is over, so only whoever leads the shop can weigh it again.</Muted>
        )}
        <Choices<Why>
          name="why"
          legend="What was it?"
          value={why}
          onChange={setWhy}
          options={[
            { value: "none", title: "Nothing special" },
            { value: "darker", title: "Roasted darker on purpose" },
            { value: "scale", title: "The scale was wrong" },
            {
              value: "got_away",
              title: "It got away from us",
              detail: "It does not get packed, and its beans count as lost",
            },
          ]}
        />
        <TextArea
          label="A note"
          optional
          rows={2}
          maxLength={500}
          value={note}
          onChange={(e) => setNote(e.target.value)}
        />
        <Wrong>{wrong}</Wrong>
        <Row gap={10} wrap>
          <Button type="submit" busy={busy}>
            Save
          </Button>
          <Button look="second" onClick={() => setOpen(false)}>
            Cancel
          </Button>
        </Row>
      </Stack>
    </form>
  );
}
