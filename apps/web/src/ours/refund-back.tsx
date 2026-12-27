"use client";

import { type Payment, refundOtherWay } from "@eightblocks/contracts";
import { Button, Field, Note, Stack, Text } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { askApi } from "../browser/api";
import { useCall, Wrong } from "../browser/use-call";

/** The card is closed, so the money lies with us until one of us has paid it another way (Web 10.3). */
export function RefundBack({
  refund: r,
  many,
  timeZone,
  today,
}: {
  readonly refund: Payment["cameBack"][number];
  /** The payment has more than one order. */
  readonly many: boolean;
  readonly timeZone: string;
  readonly today: string;
}) {
  const router = useRouter();
  const [how, setHow] = useState("");
  const { busy, wrong, setWrong, run } = useCall();
  const send = () => {
    if (how.trim().length < 3) return setWrong("Write how you paid it. The customer reads it.");
    void run(
      async (once) => {
        await askApi(refundOtherWay, { params: { id: r.id }, body: { how } }, { key: once });
        router.refresh();
      },
      (error) => (error.code === "too_late" ? "Somebody has written that down already." : null),
    );
  };
  return (
    <Note
      kind="bad"
      title={`${w.usd(r.cents)}${many ? ` for ${r.order}` : ""} came back ${w.latelyInText(r.at, timeZone, today)}`}
      live={false}
    >
      <Stack gap={16}>
        <Text as="p">
          The card is closed. We have asked the customer how they want their money. Pay it, and write here
          how.
        </Text>
        <Field
          label="How you paid it"
          placeholder="Check 1042, mailed today"
          maxLength={200}
          value={how}
          onChange={(e) => setHow(e.target.value)}
          help="The customer reads this in an email."
        />
        <Wrong>{wrong}</Wrong>
        <Button busy={busy} onClick={send}>
          It is paid
        </Button>
      </Stack>
    </Note>
  );
}
