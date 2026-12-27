"use client";

import { saveMonthNote } from "@eightblocks/contracts";
import { Button, Muted, Row, Stack, TextArea } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { askApi } from "../browser/api";
import { useCall, Wrong } from "../browser/use-call";

/** Two notes at the end of a month. They come back next to the following one (Web 15.2). */
export function MonthNotes({
  shop,
  month,
  wentWell,
  toChange,
  mayWrite,
  backOn,
}: {
  readonly shop: string;
  readonly month: string;
  readonly wentWell: string | null;
  readonly toChange: string | null;
  readonly mayWrite: boolean;
  readonly backOn: string;
}) {
  const router = useRouter();
  const [well, setWell] = useState(wentWell ?? "");
  const [change, setChange] = useState(toChange ?? "");
  const [saved, setSaved] = useState(false);
  const { busy, wrong, run } = useCall();
  const save = () =>
    run(async () => {
      await askApi(saveMonthNote, {
        params: { shop, month },
        body: { wentWell: well.trim() || null, toChange: change.trim() || null },
      });
      setSaved(true);
      router.refresh();
    });
  const typed = (set: (v: string) => void) => (e: { target: { value: string } }) => {
    set(e.target.value);
    setSaved(false);
  };
  return (
    <Stack gap={14}>
      <TextArea
        label="What went well"
        rows={3}
        maxLength={1000}
        value={well}
        onChange={typed(setWell)}
        readOnly={!mayWrite}
      />
      <TextArea
        label="What to change"
        rows={3}
        maxLength={1000}
        value={change}
        onChange={typed(setChange)}
        readOnly={!mayWrite}
      />
      {mayWrite ? (
        <Row gap={14}>
          <Button look="second" small busy={busy} onClick={() => void save()}>
            Save
          </Button>
          <span role="status">
            {saved ? <Muted>Saved. We bring both back on {w.monthDay(backOn)}.</Muted> : null}
          </span>
        </Row>
      ) : null}
      <Wrong>{wrong}</Wrong>
    </Stack>
  );
}
