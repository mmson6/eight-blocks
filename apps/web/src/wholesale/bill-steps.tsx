"use client";

import { setWholesaleBill } from "@eightblocks/contracts";
import { REMIND_AGAIN_DAYS } from "@eightblocks/core/live";
import { Button, Stack } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { askApi } from "../browser/api";
import { useCall, Wrong } from "../browser/use-call";

const WORDS = {
  remind: { does: "Send a reminder", did: "We wrote to them" },
  arrived: { does: "It arrived", did: "Paid" },
  not_arrived: { does: "It did not arrive", did: "Open again" },
} as const;

/** One step with an invoice that is paid to the shop. */
export function BillButton({
  shop,
  number,
  what,
  name,
  look = "second",
}: {
  readonly shop: string;
  readonly number: string;
  readonly what: keyof typeof WORDS;
  /** Of the business. */
  readonly name: string;
  readonly look?: "main" | "second";
}) {
  const router = useRouter();
  const { busy, wrong, run } = useCall();
  const [did, setDid] = useState(false);
  const press = () =>
    void run(
      async () => {
        await askApi(setWholesaleBill, { params: { shop, number }, body: { what } });
        setDid(true);
        router.refresh();
      },
      (error) =>
        error.code === "too_often"
          ? `They had one less than ${w.daysLong(REMIND_AGAIN_DAYS)} ago.`
          : "It has changed meanwhile.",
    );
  return (
    <Stack gap={6}>
      {did ? (
        <span role="status" className="t t--muted">
          {WORDS[what].did}
        </span>
      ) : (
        <Button
          look={look}
          small
          busy={busy}
          onClick={press}
          aria-label={`${WORDS[what].does}: ${name}, ${number}`}
        >
          {WORDS[what].does}
        </Button>
      )}
      <Wrong>{wrong}</Wrong>
    </Stack>
  );
}
