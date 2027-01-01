"use client";

import { pauseShop } from "@eightblocks/contracts";
import { LONGEST_PAUSE_DAYS, REMIND_PAUSED_AFTER_DAYS } from "@eightblocks/core/live";
import { Button, ButtonLink, Choices, Field, Row, Stack } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { askApi } from "../browser/api";
import { useCall, Wrong } from "../browser/use-call";
import { paths } from "../paths";

type Until = "tomorrow" | "day" | "open";

export function PauseForm({
  shop,
  today,
  was = null,
}: {
  readonly shop: string;
  readonly today: string;
  /** They are on a break already, and it gets another end or another line. */
  readonly was?: { readonly until: string | null; readonly note: string | null } | null;
}) {
  const router = useRouter();
  const [until, setUntil] = useState<Until>(was ? (was.until ? "day" : "open") : "tomorrow");
  const [day, setDay] = useState(was?.until ?? w.plusDays(today, 7));
  const [note, setNote] = useState(was?.note ?? "");
  const { busy, wrong, setWrong, run } = useCall();
  const pause = () => {
    if (until === "day" && !(day > today)) return setWrong("Choose a day after today.");
    void run(async () => {
      await askApi(pauseShop, {
        params: { shop },
        body: {
          until: until === "tomorrow" ? "tomorrow" : until === "day" ? day : null,
          note: note.trim() || null,
        },
      });
      router.push(paths.shop(shop));
      router.refresh();
    });
  };
  return (
    <Stack gap={24}>
      <Choices
        name="until"
        legend="Until when?"
        hideLegend
        value={until}
        onChange={(v) => {
          setUntil(v);
          setWrong("");
        }}
        options={[
          {
            value: "tomorrow",
            title: "Until tomorrow morning",
            detail: "We turn orders back on at 8:00 am",
          },
          { value: "day", title: "Until a day you choose", detail: "Holiday, repair, a full week" },
          {
            value: "open",
            title: "Until I turn it back on",
            detail: `We remind you after ${REMIND_PAUSED_AFTER_DAYS} days`,
          },
        ]}
      />
      {until === "day" ? (
        <Field
          label="Orders are on again from"
          type="date"
          min={w.plusDays(today, 1)}
          max={w.plusDays(today, LONGEST_PAUSE_DAYS)}
          value={day}
          onChange={(e) => setDay(e.target.value)}
        />
      ) : null}
      <Field
        label="What customers read"
        optional
        maxLength={200}
        placeholder="We are catching up. Back tomorrow."
        value={note}
        onChange={(e) => setNote(e.target.value)}
      />
      <Wrong>{wrong}</Wrong>
      <Row gap={12} wrap>
        <Button busy={busy} onClick={pause}>
          {was ? "Save" : "Pause"}
        </Button>
        <ButtonLink look="second" to={paths.shop(shop)}>
          {was ? "Leave it" : "Keep taking orders"}
        </ButtonLink>
      </Row>
    </Stack>
  );
}
