"use client";

import { askForSample, type Suppliers } from "@eightblocks/contracts";
import { Button, ButtonLink, Choices, Muted, Row, Sheet, Stack, State, Table, Text } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { askApi } from "../browser/api";
import { useCall, Wrong } from "../browser/use-call";
import { paths } from "../paths";

type Supplier = Suppliers["roasters"][number];

/** Who brings 5 lb bags to this address, from which price on, and until when to order (Web 13.10). */
export function SupplierTable({
  company,
  roasters,
  today,
}: {
  readonly company: string;
  readonly roasters: readonly Supplier[];
  readonly today: string;
}) {
  const [asks, setAsks] = useState<Supplier | null>(null);
  return (
    <>
      <Table
        caption="Roasters who supply businesses"
        columns={[
          { name: "Roaster", width: "23%" },
          { name: "5 lb from", right: true, width: "10%" },
          { name: "Roasts", width: "11%" },
          { name: "Orders close", width: "18%" },
          { name: "Delivers", width: "14%" },
          { name: <span className="sr-only">What you can do</span>, right: true },
        ]}
        rows={roasters.map((r) => {
          const from = r.fromCents === null ? "" : w.price(r.fromCents);
          const days = r.weekdays.map(w.weekdayShort).join(", ");
          const closes = r.closes ? w.closesSays(r.closes, r.weekdays) : "";
          const brings = w.deliversSays(r.way, r.deliversMiles);
          const known =
            r.state?.is === "asked"
              ? "Waits for their yes"
              : r.state?.is === "open"
                ? "You have an account"
                : null;
          const can = r.way !== null && r.coffees.length > 0;
          const buttons = (
            <Row key="do" gap={8} className="buttons-end">
              {r.samples && can ? (
                <Button
                  look="second"
                  small
                  onClick={() => setAsks(r)}
                  aria-label={`Free sample: ${r.shop.name}`}
                >
                  Free sample
                </Button>
              ) : null}
              {can ? (
                <ButtonLink
                  look="second"
                  small
                  to={paths.business(company, "order", { roaster: r.shop.slug })}
                  label={`Order: ${r.shop.name}`}
                >
                  Order
                </ButtonLink>
              ) : null}
            </Row>
          );
          return {
            key: r.shop.id,
            cells: [
              <span key="name" className="stack" style={{ gap: 2 }}>
                {r.shop.name}
                {known ? (
                  <Muted size={14}>{known}</Muted>
                ) : r.next ? (
                  <Muted size={14}>Next roast {w.day(r.next.roastOn, today)}</Muted>
                ) : null}
              </span>,
              from,
              days,
              closes,
              r.way === null ? <State key="far">{brings}</State> : brings,
              buttons,
            ],
            phone: {
              title: r.shop.name,
              sub: [from ? `5 lb from ${from}` : null, days ? `Roasts ${days}` : null, brings, known]
                .filter(Boolean)
                .join(". "),
              action: buttons,
            },
          };
        })}
      />
      <Muted size={14} as="p">
        A free sample is one 12 oz bag, once from each roaster. A roaster says yes to a new business once,
        with your first order.
      </Muted>
      {asks ? <Sample company={company} roaster={asks} onClose={() => setAsks(null)} /> : null}
    </>
  );
}

function Sample({
  company,
  roaster: r,
  onClose,
}: {
  readonly company: string;
  readonly roaster: Supplier;
  readonly onClose: () => void;
}) {
  const router = useRouter();
  const { busy, wrong, run } = useCall();
  const [rowId, setRowId] = useState(r.coffees[0]?.rowId ?? "");
  const ask = () =>
    void run(
      async (key) => {
        const { number } = await askApi(
          askForSample,
          { params: { company }, body: { shopId: r.shop.id, rowId } },
          { key },
        );
        router.push(paths.business(company, `orders/${number}`));
      },
      (error) =>
        error.code === "too_often"
          ? "You have had one from this roaster."
          : error.code === "sold_out"
            ? "This coffee has no roast right now. Pick another one."
            : null,
    );
  return (
    <Sheet title={`A free sample from ${w.shortShop(r.shop.name)}`} onClose={onClose} width={480}>
      <Stack gap={16}>
        <Choices
          name="coffee"
          legend="Which coffee?"
          value={rowId}
          onChange={setRowId}
          options={r.coffees.map((c) => ({
            value: c.rowId,
            title: c.name,
            detail: `${w.price(c.priceCents)} for 5 lb`,
          }))}
        />
        <Text as="p" size={15}>
          {w.SAMPLE_SAYS}, from the next roast. They see who asks and say yes or no.
        </Text>
        <Wrong>{wrong}</Wrong>
        <Row gap={10} wrap>
          <Button busy={busy} onClick={ask}>
            Ask for it
          </Button>
          <Button look="second" onClick={onClose}>
            Not now
          </Button>
        </Row>
      </Stack>
    </Sheet>
  );
}
