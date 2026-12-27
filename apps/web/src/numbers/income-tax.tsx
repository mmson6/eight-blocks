"use client";

import { paidIncomeTax, putAside, saveNumbersSetting } from "@eightblocks/contracts";
import { Button, Field, Grid, Muted, P, Row, Sheet, Stack, Text } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { askApi } from "../browser/api";
import { useCall, Wrong } from "../browser/use-call";
import { bpsOf, centsOf, inField, percentInField } from "./typed";

/** "I moved $252" (Web 17.7) */
export function MovedIt({
  shop,
  cents,
  movedOn,
  today,
}: {
  readonly shop: string;
  readonly cents: number;
  readonly movedOn: string | null;
  readonly today: string;
}) {
  const router = useRouter();
  const { busy, wrong, run } = useCall();
  if (movedOn) {
    return (
      <Text strong role="status">
        Moved {w.when(movedOn, today) === "today" ? "today" : `on ${w.monthDay(movedOn)}`}
      </Text>
    );
  }
  return (
    <>
      <Row>
        <Button
          busy={busy}
          onClick={() =>
            void run(async (key) => {
              await askApi(putAside, { params: { shop }, body: { cents } }, { key });
              router.refresh();
            })
          }
        >
          I moved {w.whole(cents)}
        </Button>
      </Row>
      <Wrong>{wrong}</Wrong>
    </>
  );
}

/** The part of what is kept that belongs to the tax office. The accountant says it. */
export function TaxShare({ shop, bps }: { readonly shop: string; readonly bps: number | null }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [part, setPart] = useState(percentInField(bps));
  const [tried, setTried] = useState(false);
  const { busy, wrong, run } = useCall();
  const typed = bpsOf(part);
  const partWrong = typed === null || typed < 100 || typed > 6000 ? "Type a number from 1 to 60." : null;
  return (
    <>
      <Row>
        <Button look={bps === null ? "main" : "second"} small={bps !== null} onClick={() => setOpen(true)}>
          {bps === null ? "Choose a part" : `Change the ${w.percent(bps)}`}
        </Button>
      </Row>
      {open ? (
        <Sheet title="The part for income tax" onClose={() => setOpen(false)} width={480}>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              setTried(true);
              if (partWrong || typed === null) return;
              void run(async () => {
                await askApi(saveNumbersSetting, { params: { shop }, body: { incomeTaxBps: typed } });
                setOpen(false);
                router.refresh();
              });
            }}
          >
            <Stack gap={18}>
              <P>
                For federal and state tax together, and for your own social security. It depends on what else
                you earn, so ask your accountant. Until they answer, a quarter is a careful start for many
                small shops.
              </P>
              <Field
                label="Of what you keep"
                inputMode="decimal"
                placeholder="25%"
                value={part}
                onChange={(e) => setPart(e.target.value)}
                wrong={tried ? partWrong : null}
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

/** One of the four payments of a year is made. */
export function PaidPart({
  shop,
  dueOn,
  cents: about,
  today,
}: {
  readonly shop: string;
  readonly dueOn: string;
  readonly cents: number | null;
  readonly today: string;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [amount, setAmount] = useState(inField(about));
  const [on, setOn] = useState(today);
  const [tried, setTried] = useState(false);
  const { busy, wrong, run } = useCall();
  const cents = centsOf(amount);
  const amountWrong = cents === null ? "Type an amount, like $1,870." : null;
  const onWrong = on === "" ? "Choose a day." : on > today ? "This day is still to come." : null;
  return (
    <>
      <Button
        look="second"
        small
        onClick={() => setOpen(true)}
        aria-label={`I paid it, due ${w.monthDay(dueOn)}`}
      >
        I paid it
      </Button>
      {open ? (
        <Sheet title={`Income tax, due ${w.monthDay(dueOn)}`} onClose={() => setOpen(false)} width={480}>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              setTried(true);
              if (amountWrong || onWrong || cents === null) return;
              void run(
                async () => {
                  await askApi(paidIncomeTax, { params: { shop }, body: { dueOn, cents, on } });
                  setOpen(false);
                  router.refresh();
                },
                (error) =>
                  error.code === "changed_meanwhile" ? "This one is marked as paid already." : null,
              );
            }}
          >
            <Stack gap={18}>
              <Grid cols={2} gap={14}>
                <Field
                  label="Paid"
                  inputMode="decimal"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  wrong={tried ? amountWrong : null}
                />
                <Field
                  label="On"
                  type="date"
                  max={today}
                  value={on}
                  onChange={(e) => setOn(e.target.value)}
                  wrong={tried ? onWrong : null}
                />
              </Grid>
              <Muted size={14}>
                Federal and state together. It leaves the bank, and is no cost of the shop.
              </Muted>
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
