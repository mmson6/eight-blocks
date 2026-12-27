"use client";

import { type BusinessOrderPage, cancelBusinessOrder, changeBusinessOrder } from "@eightblocks/contracts";
import { Button, Line, Lines, Muted, Row, Sheet, Stack, Stepper, Text } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { askApi } from "../browser/api";
import { useCall, Wrong } from "../browser/use-call";
import { paths } from "../paths";

/** What is in an order. Until orders for its roast close it can be changed, or called off. */
export function OrderSteps({
  company,
  order: o,
}: {
  readonly company: string;
  readonly order: BusinessOrderPage;
}) {
  const router = useRouter();
  const { busy, wrong, setWrong, run } = useCall();
  const [edits, setEdits] = useState<Readonly<Record<string, number>> | null>(null);
  const [asks, setAsks] = useState(false);
  const params = { company, number: o.number };
  const isRegular = o.kind === "regular";
  const now = Object.fromEntries(o.lines.map((l) => [l.rowId, l.bags]));
  // Whatever is in it, and what else can be in the same roast.
  const all = edits
    ? [
        ...o.lines.map((l) => ({ rowId: l.rowId, name: l.name, priceCents: l.priceCents })),
        ...o.list.filter((c) => !o.lines.some((l) => l.rowId === c.rowId)),
      ]
    : [];
  const lines = Object.entries(edits ?? {}).flatMap(([rowId, bags]) => (bags > 0 ? [{ rowId, bags }] : []));
  const late = () => {
    router.refresh();
    return "Orders for this roast have closed, so it stays as it is.";
  };
  const save = () => {
    if (lines.length === 0) return setWrong("Leave at least one bag in it, or call it off.");
    void run(
      async () => {
        await askApi(changeBusinessOrder, { params, body: { lines } });
        setEdits(null);
        router.refresh();
      },
      (error) => (error.code === "too_late" ? late() : null),
    );
  };
  const cancel = () =>
    void run(
      async () => {
        await askApi(cancelBusinessOrder, { params });
        setAsks(false);
        if (isRegular) router.push(paths.business(company, "regular"));
        router.refresh();
      },
      (error) => (error.code === "too_late" ? late() : null),
    );
  return (
    <Stack gap={14} as="section">
      <Text as="h2" strong size={18}>
        What is in it
      </Text>
      {edits ? (
        <Lines label="What is in it" className="rows--lined">
          {all.map((c) => (
            <Line key={c.rowId} title={c.name} sub={`${w.price(c.priceCents)} for 5 lb`}>
              <Stepper
                label={c.name}
                min={0}
                max={200}
                value={edits[c.rowId] ?? 0}
                onChange={(n) => {
                  setWrong("");
                  setEdits({ ...edits, [c.rowId]: n });
                }}
              />
            </Line>
          ))}
        </Lines>
      ) : (
        <Lines label="What is in it" className="rows--lined">
          {o.lines.map((l) => (
            <Line
              key={l.rowId}
              title={l.name}
              sub={o.kind === "sample" ? w.SAMPLE_SAYS : `${w.bagsOf(l.bags)}, ${w.price(l.priceCents)} each`}
              value={o.kind === "sample" ? "$0.00" : w.usd(l.bags * l.priceCents)}
            />
          ))}
        </Lines>
      )}
      <Wrong>{wrong}</Wrong>
      {edits ? (
        <Row gap={10} wrap>
          <Button busy={busy} onClick={save}>
            Save
          </Button>
          <Button look="second" onClick={() => setEdits(null)}>
            Keep it as it is
          </Button>
        </Row>
      ) : o.mayChange || o.mayCancel ? (
        <Row gap={10} wrap>
          {o.mayChange ? (
            <Button look="second" small onClick={() => setEdits(now)}>
              Change the bags
            </Button>
          ) : null}
          {o.mayCancel ? (
            <Button look="second" small onClick={() => setAsks(true)}>
              {isRegular ? "Skip this one" : "Call it off"}
            </Button>
          ) : null}
        </Row>
      ) : null}
      {(o.mayChange || o.mayCancel) && o.openUntil && !edits ? (
        <Muted size={14}>Until {w.dayAndTime(o.openUntil, o.timeZone, o.today)}</Muted>
      ) : null}
      {asks ? (
        <Sheet
          title={isRegular ? "Skip this one?" : "Call this order off?"}
          onClose={() => setAsks(false)}
          width={460}
        >
          <Stack gap={16}>
            <Text as="p">
              {isRegular
                ? `Nothing comes this time. The next one after it comes as always.`
                : `${w.shortShop(o.shop.name)} takes it out of the roast, and nothing is owed.`}
            </Text>
            <Wrong>{wrong}</Wrong>
            <Row gap={10} wrap>
              <Button busy={busy} onClick={cancel}>
                {isRegular ? "Skip it" : "Call it off"}
              </Button>
              <Button look="second" onClick={() => setAsks(false)}>
                Keep it
              </Button>
            </Row>
          </Stack>
        </Sheet>
      ) : null}
    </Stack>
  );
}
