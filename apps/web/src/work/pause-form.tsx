"use client";

import { pauseShop } from "@eightblocks/contracts";
import { Button, ButtonLink, Choices, Field, Row, Stack } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { askApi } from "../browser/api";
import { useCall, Wrong } from "../browser/use-call";
import { paths } from "../paths";

type Until = "tomorrow" | "day" | "open";

export function PauseForm({ shop, today }: { readonly shop: string; readonly today: string }) {
  const router = useRouter();
  const [until, setUntil] = useState<Until>("tomorrow");
  const [day, setDay] = useState(w.plusDays(today, 7));
  const [note, setNote] = useState("");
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
          { value: "open", title: "Until I turn it back on", detail: "We remind you after 3 days" },
        ]}
      />
      {until === "day" ? (
        <Field
          label="Orders are on again from"
          type="date"
          min={w.plusDays(today, 1)}
          max={w.plusDays(today, 365)}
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
          Pause
        </Button>
        <ButtonLink look="second" to={paths.shop(shop)}>
          Keep taking orders
        </ButtonLink>
      </Row>
    </Stack>
  );
}
