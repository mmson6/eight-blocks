"use client";

import { taxFiled } from "@eightblocks/contracts";
import { TELL_TAX_DAYS } from "@eightblocks/core/live";
import { Button, ButtonLink, Field, Grid, Muted, Note, Row, Stack } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { askApi } from "../browser/api";
import { useCall, Wrong } from "../browser/use-call";
import { centsOf, inField } from "./typed";

/** "I filed it" (Web 17.6). The lines stay as they were that day. */
export function FiledForm({
  shop,
  today,
  from,
  until,
  dueOn,
  toPay,
  filed,
  next,
  back,
}: {
  readonly shop: string;
  readonly today: string;
  readonly from: string;
  readonly until: string;
  readonly dueOn: string;
  /** By the day on which it was filed. */
  readonly toPay: { readonly onTime: number; readonly late: number };
  readonly filed: {
    readonly on: string;
    readonly paid: number | null;
    readonly confirmation: string | null;
  } | null;
  readonly next: { readonly from: string; readonly until: string; readonly dueOn: string };
  readonly back: string;
}) {
  const router = useRouter();
  const [on, setOn] = useState(filed?.on ?? today);
  /** Null: what the sheet says for this day. */
  const [typed, setTyped] = useState(filed ? inField(filed.paid) : null);
  const paid = typed ?? inField(on <= dueOn ? toPay.onTime : toPay.late);
  const [number, setNumber] = useState(filed?.confirmation ?? "");
  const [tried, setTried] = useState(false);
  const { busy, wrong, run } = useCall();
  const cents = paid.trim() === "" ? null : centsOf(paid);
  const wrongs = {
    on:
      on === ""
        ? "Choose a day."
        : on > today
          ? "This day is still to come."
          : on <= until
            ? "The period was not over yet."
            : null,
    paid: paid.trim() !== "" && cents === null ? "Type an amount, like $457." : null,
  };
  return (
    <form
      style={{ maxWidth: 540 }}
      onSubmit={(e) => {
        e.preventDefault();
        setTried(true);
        if (wrongs.on || wrongs.paid) return;
        void run(async () => {
          await askApi(taxFiled, {
            params: { shop },
            body: { from, filedOn: on, paidCents: cents, confirmation: number.trim() || null },
          });
          router.push(back);
          router.refresh();
        });
      }}
    >
      <Stack gap={18}>
        <Grid cols={2} gap={14}>
          <Field
            label="Filed on"
            type="date"
            max={today}
            value={on}
            onChange={(e) => setOn(e.target.value)}
            wrong={tried ? wrongs.on : null}
          />
          <Field
            label="Paid"
            inputMode="decimal"
            value={paid}
            onChange={(e) => setTyped(e.target.value)}
            wrong={tried ? wrongs.paid : null}
          />
        </Grid>
        <Field
          label="Confirmation number"
          optional
          maxLength={80}
          autoComplete="off"
          placeholder="From the last page"
          help="Keep it. It is your proof if a letter comes."
          value={number}
          onChange={(e) => setNumber(e.target.value)}
        />
        <Note title={`Next: ${w.day(next.dueOn, today)}`} live={false}>
          <span>
            For {w.periodShort(next.from, next.until)}. We remind you {w.daysLong(TELL_TAX_DAYS)} before.
          </span>
        </Note>
        <Wrong>{wrong}</Wrong>
        <Row gap={10} wrap>
          <Button type="submit" busy={busy}>
            Save
          </Button>
          <ButtonLink look="second" to={back}>
            Cancel
          </ButtonLink>
        </Row>
        <Muted size={14}>
          It leaves the bank in your cash plan. It is not a cost, because this money was never yours.
        </Muted>
      </Stack>
    </form>
  );
}
