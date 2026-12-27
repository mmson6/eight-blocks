"use client";

import { saveTypedWeek, type WeekToType } from "@eightblocks/contracts";
import { Button, ButtonLink, Falls, Field, Grid, OUT, Row, Stack } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { askApi } from "../browser/api";
import { useCall, Wrong } from "../browser/use-call";
import { centsOf, inField } from "./typed";

/** Drinks and food in two numbers, and at once what they do for the rent (Web 18.12). */
export function DrinksForm({
  shop,
  week: p,
  back,
}: {
  readonly shop: string;
  readonly week: WeekToType;
  readonly back: string;
}) {
  const router = useRouter();
  const [amount, setAmount] = useState(inField(p.drinks));
  const [part, setPart] = useState(`${Math.round(p.drinksCostBps / 100)}¢`);
  const [tried, setTried] = useState(false);
  const { busy, wrong, run } = useCall();
  const fromFile = p.drinksFromFile;
  const cents = fromFile ?? centsOf(amount);
  // "30", "30¢", "30%" all mean the same here.
  const ofDollar = /^\s*\d{1,2}\s*[¢%]?\s*$/.test(part) ? Number(part.replace(/\D/g, "")) : null;
  const amountWrong = cents === null ? "Type an amount, like $5,120. A zero is fine." : null;
  const partWrong = ofDollar === null || ofDollar > 95 ? "Type cents of each dollar, like 30." : null;
  const left = cents === null || ofDollar === null ? null : Math.round((cents * (100 - ofDollar)) / 100);
  const kept = left === null ? null : p.afterBags + left - p.shop;
  const dollars = (n: number) => Math.round(n / 100);
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        setTried(true);
        if (cents === null || ofDollar === null || partWrong) return;
        void run(async () => {
          await askApi(saveTypedWeek, {
            params: { shop, week: p.from },
            body: {
              places: {},
              sellsDrinks: true,
              drinksCostBps: ofDollar * 100,
              ...(fromFile === null ? { drinks: cents } : {}),
            },
          });
          router.push(back);
          router.refresh();
        });
      }}
    >
      <Stack gap={[24, 32]}>
        <Grid cols={[1, 2]} gap={16}>
          <Field
            label={p.isLast ? "Drinks and food last week" : `Drinks and food, ${w.weekName(p.from, p.until)}`}
            readOnly={fromFile !== null}
            inputMode="decimal"
            placeholder="$5,120"
            help={fromFile === null ? "Without sales tax and tips" : "From your file"}
            value={fromFile === null ? amount : w.usd(fromFile)}
            onChange={(e) => setAmount(e.target.value)}
            wrong={tried ? amountWrong : null}
          />
          <Field
            label="Milk, cups, and pastries take, of each dollar"
            inputMode="numeric"
            help="Rough is fine. Last month’s invoices divided by last month’s drinks"
            value={part}
            onChange={(e) => setPart(e.target.value)}
            wrong={tried ? partWrong : null}
          />
        </Grid>
        {left !== null && kept !== null && cents !== null && cents > 0 ? (
          <Falls
            label="What drinks do for the shop"
            rows={[
              {
                name: "Your coffee, after its bags",
                value: dollars(p.afterBags),
                text: w.whole(p.afterBags),
                kind: "in",
              },
              {
                name: "Drinks and food, after milk and cups",
                sub: `${w.whole(cents)} less ${ofDollar}¢ of each dollar`,
                value: dollars(left),
                text: w.whole(left),
                kind: "in",
              },
              {
                name: "The shop",
                sub: "Rent, wages, and the rest",
                value: dollars(p.shop),
                text: w.whole(p.shop),
                kind: "out",
                color: OUT[2],
              },
              {
                name: kept < 0 ? "What the week cost you" : "What you kept",
                value: dollars(kept),
                text: w.whole(kept),
                kind: "left",
              },
            ]}
          />
        ) : null}
        <Wrong>{wrong}</Wrong>
        <Row gap={10} wrap>
          <Button type="submit" busy={busy}>
            Save
          </Button>
          <ButtonLink look="second" to={back}>
            Cancel
          </ButtonLink>
        </Row>
      </Stack>
    </form>
  );
}
