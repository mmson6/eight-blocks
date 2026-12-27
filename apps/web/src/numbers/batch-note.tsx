"use client";

import { noteBatch } from "@eightblocks/contracts";
import { Button, Row, Sheet, Stack, TextArea } from "@eightblocks/ui";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { askApi } from "../browser/api";
import { useCall, Wrong } from "../browser/use-call";

/** "Write why": a few words beside the batch that lost too much (Web 16.9). */
export function BatchNote({
  shop,
  id,
  note,
}: {
  readonly shop: string;
  readonly id: string;
  readonly note: string | null;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState(note ?? "");
  const { busy, wrong, setWrong, run } = useCall();
  return (
    <>
      <Button look="second" small onClick={() => setOpen(true)}>
        {note ? "Change the note" : "Write why"}
      </Button>
      {open ? (
        <Sheet title="Why was it different?" onClose={() => setOpen(false)} width={480}>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (text.trim() === "") {
                setWrong("A few words are enough.");
                return;
              }
              void run(async () => {
                await askApi(noteBatch, { params: { shop, id }, body: { note: text.trim() } });
                setOpen(false);
                router.refresh();
              });
            }}
          >
            <Stack gap={18}>
              <TextArea
                label="What happened?"
                rows={3}
                maxLength={500}
                placeholder="Cold drum, forgot the timer, a sample for the café"
                value={text}
                onChange={(e) => setText(e.target.value)}
              />
              <Wrong>{wrong}</Wrong>
              <Row>
                <Button type="submit" busy={busy}>
                  Save
                </Button>
              </Row>
            </Stack>
          </form>
        </Sheet>
      ) : null}
    </>
  );
}
