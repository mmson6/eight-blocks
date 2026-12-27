"use client";

import {
  type ApiError,
  type CoffeeSheet,
  deleteSize,
  type Keeps,
  type SizeOfCoffee,
  saveSize,
  whatItKeeps,
} from "@eightblocks/contracts";
import { Button, Check, Field, Grid, Row, Sheet, Stack, Text } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import { useEffect, useState } from "react";
import { askApi } from "../browser/api";
import { useCall, Wrong } from "../browser/use-call";
import { ALL_GRINDS, centsFrom, gramsFrom, inField } from "./shelf-words";

type Grind = SizeOfCoffee["grinds"][number];

/** "$1.63 an ounce. The 12 oz bag is $1.83." */
function perOunce(cents: number, grams: number, others: readonly SizeOfCoffee[]): string {
  const each = (c: number, g: number) => w.usd(Math.round(c / (g / 28.349523125)));
  const [other] = others;
  return `${each(cents, grams)} an ounce.${other ? ` The ${other.label} bag is ${each(other.cents, other.grams)}.` : ""}`;
}

/** A size and its price, and what it leaves (Web 8.14). */
export function SizeSheet({
  shop,
  coffee,
  size,
  onClose,
  onSaved,
}: {
  readonly shop: string;
  readonly coffee: CoffeeSheet;
  /** null: a new one. */
  readonly size: SizeOfCoffee | null;
  readonly onClose: () => void;
  readonly onSaved: () => void;
}) {
  const [label, setLabel] = useState(size?.label ?? "");
  const [price, setPrice] = useState(size ? inField(size.cents) : "");
  const [grinds, setGrinds] = useState<readonly Grind[]>(
    size?.grinds ?? coffee.sizes[0]?.grinds ?? ALL_GRINDS,
  );
  const [on, setOn] = useState(size?.available ?? true);
  const { busy, wrong, setWrong, run } = useCall();
  // The label of an old size may say something of its own. Its weight stays what it was.
  const grams = size && label.trim() === size.label ? size.grams : gramsFrom(label);
  const cents = centsFrom(price);
  const others = coffee.sizes.filter((s) => s.id !== size?.id);

  const [keeps, setKeeps] = useState<Keeps | null>(size?.keeps ?? null);
  const sees = coffee.madeOf !== null;
  useEffect(() => {
    if (!sees || !grams || !cents) return;
    let over = false;
    const wait = setTimeout(() => {
      askApi(whatItKeeps, { params: { shop, id: coffee.id }, query: { grams, cents } })
        .then((a) => {
          if (!over) setKeeps(a.keeps);
        })
        // Without the number the sheet still works.
        .catch(() => undefined);
    }, 250);
    return () => {
      over = true;
      clearTimeout(wait);
    };
  }, [sees, grams, cents, shop, coffee.id]);

  const save = () => {
    if (!grams) return setWrong("Write the size as it stands on the bag: 12 oz, 2 lb, 250 g.");
    if (!cents || cents < 100) return setWrong("Write a price, such as 22.00.");
    if (grinds.length === 0) return setWrong("Choose at least one way to grind it. Whole bean counts.");
    void run(
      async () => {
        await askApi(saveSize, {
          params: { shop, id: coffee.id },
          body: { size: size?.id, label: label.trim(), grams, cents, grinds: [...grinds], available: on },
        });
        onSaved();
      },
      (error: ApiError) => (error.details.why === "there_already" ? "This size is there already." : null),
    );
  };
  const remove = () =>
    run(async () => {
      if (size) await askApi(deleteSize, { params: { shop, id: coffee.id, size: size.id } });
      onSaved();
    });

  return (
    <Sheet title={size ? `${size.label} bag` : "A new size"} onClose={onClose} width={520}>
      <Stack gap={18}>
        <Grid cols={2} gap={14}>
          <Field
            label="Size"
            placeholder="12 oz"
            maxLength={30}
            value={label}
            onChange={(e) => setLabel(e.target.value)}
          />
          <Field
            label="Price"
            inputMode="decimal"
            placeholder="22.00"
            value={price}
            onChange={(e) => setPrice(e.target.value)}
            help={cents && grams ? perOunce(cents, grams, others) : undefined}
          />
        </Grid>
        <fieldset className="plain-fieldset">
          <legend className="field__label">Grinds</legend>
          <Row gap={[14, 20]} wrap>
            {ALL_GRINDS.map((g) => (
              <Check
                key={g}
                checked={grinds.includes(g)}
                onChange={(e) => setGrinds(e.target.checked ? [...grinds, g] : grinds.filter((x) => x !== g))}
              >
                {w.sentence(w.grind(g))}
              </Check>
            ))}
          </Row>
        </fieldset>
        {size ? (
          <Check
            checked={on}
            onChange={(e) => setOn(e.target.checked)}
            sub="Bags already ordered stay as they are."
          >
            This size is on sale
          </Check>
        ) : null}
        {keeps && cents ? <WhatYouKeep keeps={keeps} price={cents} /> : null}
        <Wrong>{wrong}</Wrong>
        <Button full busy={busy} onClick={save}>
          Save
        </Button>
        {size && coffee.sizes.length > 1 ? (
          <Button look="danger" full busy={busy} onClick={remove}>
            Take this size away
          </Button>
        ) : null}
      </Stack>
    </Sheet>
  );
}

/** One bar for each place, as long as its share of the price. */
export function WhatYouKeep({ keeps, price }: { readonly keeps: Keeps; readonly price: number }) {
  const rows = [
    ["Your counter", keeps.counter],
    ["Eight Blocks, buying again", keeps.again],
    ["Eight Blocks, first order", keeps.first],
  ] as const;
  return (
    <div>
      <Text strong size={14}>
        What you keep
      </Text>
      <dl className="keeps">
        {rows.map(([name, cents]) => (
          <div key={name}>
            <dt>{name}</dt>
            <dd className="num">{w.usd(cents)}</dd>
            <span className="keeps__bar" aria-hidden="true">
              <span style={{ width: `${Math.max(0, Math.min(1, cents / price)) * 100}%` }} />
            </span>
          </div>
        ))}
      </dl>
    </div>
  );
}
