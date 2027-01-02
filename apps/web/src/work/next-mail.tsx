"use client";

import { type AnswerOf, type listBoxes, setShopHabits } from "@eightblocks/contracts";
import { Button, Muted, Row, Select, Stack, Text } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { askApi } from "../browser/api";
import { useCall, Wrong } from "../browser/use-call";

/** Every quarter of an hour from 6:00 am until 9:00 pm. */
const HOURS = Array.from({ length: 61 }, (_, i) => 6 * 60 + i * 15).map((at) => ({
  value: String(at),
  label: w.clock(at),
}));

/** The next mail, whose day stands on the labels. Nobody has said when it comes: then the page asks once (roasters 3.10). */
export function NextMail({
  shop,
  today,
  mail,
}: {
  readonly shop: string;
  readonly today: string;
  readonly mail: AnswerOf<typeof listBoxes>["mail"];
}) {
  const router = useRouter();
  const [change, setChange] = useState(false);
  const [at, setAt] = useState(String(mail.at ?? 13 * 60 + 30));
  const { busy, wrong, run } = useCall();
  if (mail.at !== null && !change)
    return (
      <Row gap={12} wrap align="baseline">
        <Text>
          The mail comes {w.when(mail.on, today)} at {w.clock(mail.at)}, and the labels carry that day.
        </Text>
        <Button look="quiet" small onClick={() => setChange(true)}>
          Change it
        </Button>
      </Row>
    );
  const save = () =>
    run(async () => {
      await askApi(setShopHabits, { params: { shop }, body: { mailComesAt: Number(at) } });
      setChange(false);
      router.refresh();
    });
  return (
    <Stack gap={10} className="narrow-tool">
      <Row gap={12} wrap align="end">
        <Select
          label="When does the mail usually come?"
          value={at}
          onChange={(e) => setAt(e.target.value)}
          options={HOURS}
        />
        <Button look="second" busy={busy} onClick={save}>
          Save
        </Button>
      </Row>
      <Muted size={14}>
        An hour before, we tell you if a box still has no label. A label that you print after it carries the
        day of the next mail.
      </Muted>
      <Wrong>{wrong}</Wrong>
    </Stack>
  );
}
