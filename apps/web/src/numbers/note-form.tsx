"use client";

import { deleteWeekNote, type NoteAbout, saveWeekNote } from "@eightblocks/contracts";
import { Button, ButtonLink, Check, Field, Grid, P, Row, Select, Stack, TextArea } from "@eightblocks/ui";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { askApi } from "../browser/api";
import { useCall, Wrong } from "../browser/use-call";

const ABOUT: readonly { readonly value: NoteAbout; readonly label: string }[] = [
  { value: "weather", label: "Weather" },
  { value: "price", label: "Price" },
  { value: "event", label: "Event" },
  { value: "holiday", label: "Holiday" },
  { value: "broken", label: "Something broke" },
  { value: "other", label: "Other" },
];
export interface NoteTyped {
  readonly id: string | null;
  readonly on: string;
  readonly about: NoteAbout;
  readonly body: string;
  readonly everyYear: boolean;
}

/** A few words that explain a bump next year (Web 15.11). */
export function NoteForm({
  shop,
  note,
  back,
}: {
  readonly shop: string;
  readonly note: NoteTyped;
  readonly back: string;
}) {
  const router = useRouter();
  const [n, setNote] = useState(note);
  const [tried, setTried] = useState(false);
  const { busy, wrong, run } = useCall();
  const set = (part: Partial<NoteTyped>) => setNote({ ...n, ...part });
  const done = () => {
    router.push(back);
    router.refresh();
  };
  return (
    <form
      style={{ maxWidth: 600 }}
      onSubmit={(e) => {
        e.preventDefault();
        setTried(true);
        if (n.body.trim() === "" || n.on === "") return;
        void run(async () => {
          await askApi(saveWeekNote, { params: { shop }, body: { ...n, body: n.body.trim() } });
          done();
        });
      }}
    >
      <Stack gap={18}>
        <P>Next year you will not remember why this week was odd. A few words now explain the bump later.</P>
        <TextArea
          label="What happened?"
          rows={3}
          maxLength={500}
          value={n.body}
          onChange={(e) => set({ body: e.target.value })}
          wrong={tried && n.body.trim() === "" ? "A few words are enough." : null}
        />
        <Grid cols={2} gap={14}>
          <Field
            label="When"
            type="date"
            value={n.on}
            onChange={(e) => set({ on: e.target.value })}
            wrong={tried && n.on === "" ? "Choose a day." : null}
          />
          <Select
            label="About"
            value={n.about}
            onChange={(e) => set({ about: e.target.value as NoteAbout })}
            options={ABOUT}
          />
        </Grid>
        <Check
          checked={n.everyYear}
          onChange={(e) => set({ everyYear: e.target.checked })}
          sub="Then the forecast counts it in"
        >
          This will happen again next year
        </Check>
        <Wrong>{wrong}</Wrong>
        <Row gap={10} wrap>
          <Button type="submit" busy={busy}>
            Save
          </Button>
          <ButtonLink look="second" to={back}>
            Cancel
          </ButtonLink>
          {n.id ? (
            <Button
              look="danger"
              busy={busy}
              onClick={() =>
                void run(async () => {
                  await askApi(deleteWeekNote, { params: { shop, id: n.id ?? "" } });
                  done();
                })
              }
            >
              Take it away
            </Button>
          ) : null}
        </Row>
      </Stack>
    </form>
  );
}
