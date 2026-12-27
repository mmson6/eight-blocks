"use client";

import { type OurDiscountPage, setOurDiscount, stopOurDiscount } from "@eightblocks/contracts";
import {
  Button,
  Check,
  Field,
  Grid,
  Muted,
  Note,
  Panel,
  Row,
  Stack,
  State,
  Text,
  Title,
} from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import { useRouter } from "next/navigation";
import { type FormEvent, useState } from "react";
import { askApi } from "../../browser/api";
import { useCall, Wrong } from "../../browser/use-call";
import { centsOf, inField } from "../../numbers/typed";

/** What a first order at a roaster takes off, from when until when (Web 10.14). */
export function DiscountForm({
  page: p,
  mayAll,
}: {
  readonly page: OurDiscountPage;
  readonly mayAll: boolean;
}) {
  const router = useRouter();
  const shown = p.now ?? p.next;
  const [f, setF] = useState({
    amount: inField(shown?.amountCents ?? 300),
    onlyOurCustomers: shown?.onlyOurCustomers ?? true,
    atMostOurFee: shown?.atMostOurFee ?? true,
    from: p.now ? p.today : (p.next?.from ?? p.today),
    until: shown?.until ?? "",
  });
  const { busy, wrong, setWrong, run } = useCall();
  const cents = centsOf(f.amount);
  const set = (some: Partial<typeof f>) => {
    setF({ ...f, ...some });
    setWrong("");
  };
  /** Other terms are another row with a first day. Another last day is not. */
  const isOther =
    !p.now ||
    cents !== p.now.amountCents ||
    f.onlyOurCustomers !== p.now.onlyOurCustomers ||
    f.atMostOurFee !== p.now.atMostOurFee;
  const save = (event: FormEvent) => {
    event.preventDefault();
    if (cents === null || cents < 1 || cents > 2000) return setWrong("An amount up to $20.");
    const from = isOther ? f.from : p.today;
    if (f.until && f.until < from) return setWrong("It would end before it starts.");
    void run(async () => {
      await askApi(setOurDiscount, {
        body: {
          amountCents: cents,
          onlyOurCustomers: f.onlyOurCustomers,
          atMostOurFee: f.atMostOurFee,
          from: from === p.today ? null : from,
          until: f.until || null,
        },
      });
      router.refresh();
    });
  };
  const stop = () =>
    run(async () => {
      await askApi(stopOurDiscount, {});
      router.refresh();
    });
  const when = (day: string) =>
    day.slice(0, 4) === p.today.slice(0, 4) ? w.monthDay(day) : w.monthDayYear(day);
  return (
    <Stack gap={16} as="section" aria-label="First order at a roaster">
      <Row gap={14} wrap>
        <Title>First order at a roaster</Title>
        {p.isSwitchedOff ? (
          <State tone="bad">Switched off</State>
        ) : p.now ? (
          <State tone="good">On</State>
        ) : (
          <State>{p.next ? `Starts ${when(p.next.from)}` : "Off"}</State>
        )}
      </Row>
      {p.isSwitchedOff ? (
        <Note kind="look" live={false} title="Nobody gets it right now">
          <span>It is off on the page of switches. What stands here counts again once it is on.</span>
        </Note>
      ) : null}
      <Text>
        {p.now
          ? `${w.usd(p.now.amountCents)} off since ${when(p.now.from)}${p.now.until ? `, until ${when(p.now.until)}` : ""}.`
          : "Nobody gets a discount today."}
        {p.next
          ? ` From ${when(p.next.from)}: ${w.usd(p.next.amountCents)}${p.next.until ? `, until ${when(p.next.until)}` : ""}.`
          : ""}{" "}
        We pay it, not the roaster.
      </Text>
      {mayAll ? (
        <Panel>
          <form onSubmit={save} noValidate>
            <Stack gap={18}>
              <Grid cols={[1, 3]} gap={14}>
                <Field
                  label="Amount off"
                  inputMode="decimal"
                  value={f.amount}
                  onChange={(e) => set({ amount: e.target.value })}
                />
                {isOther ? (
                  <Field
                    label="Starts"
                    type="date"
                    min={p.today}
                    value={f.from}
                    onChange={(e) => set({ from: e.target.value })}
                  />
                ) : null}
                <Field
                  label="Ends (optional)"
                  type="date"
                  min={isOther ? f.from : p.today}
                  value={f.until}
                  onChange={(e) => set({ until: e.target.value })}
                />
              </Grid>
              <Check
                checked={f.onlyOurCustomers}
                onChange={(e) => set({ onlyOurCustomers: e.target.checked })}
                sub="Never on a roastery’s own customer"
              >
                Only when we earn the first-order fee
              </Check>
              <Check checked={f.atMostOurFee} onChange={(e) => set({ atMostOurFee: e.target.checked })}>
                Never more than our commission on that order
              </Check>
              <Muted size={15}>
                Once per person per roaster, always. We look at the account, the card, and the shipping
                address.
              </Muted>
              <Wrong>{wrong}</Wrong>
              <Row gap={10} wrap>
                <Button type="submit" busy={busy} full="phone">
                  {p.now || p.next ? "Save" : "Turn it on"}
                </Button>
                {p.now || p.next ? (
                  <Button look="second" full="phone" onClick={() => void stop()}>
                    Turn it off
                  </Button>
                ) : null}
              </Row>
            </Stack>
          </form>
        </Panel>
      ) : null}
      <Muted size={15}>
        A change counts for new bags. Orders from before keep what they got, and so does a checkout that is
        open.
      </Muted>
    </Stack>
  );
}
