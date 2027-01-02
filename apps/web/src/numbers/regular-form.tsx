"use client";

import { type CostKind, deleteRegularCost, type RegularRow, saveRegularCost } from "@eightblocks/contracts";
import { cents, shopCostsFor } from "@eightblocks/core/live";
import { Button, ButtonLink, Check, Field, Grid, Muted, Note, Row, Select, Stack } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { askApi } from "../browser/api";
import { useCall, Wrong } from "../browser/use-call";
import { EVERY, type Every, kindOptions } from "./cost-form";
import { centsOf, inField } from "./typed";

const NO_COST: readonly CostKind[] = ["owner_pay", "loan_payback", "sales_tax", "income_tax"];

/** Rent, wages, and everything that comes back by itself (Web 17.4). */
export function RegularForm({
  shop,
  today,
  cost,
  back,
}: {
  readonly shop: string;
  readonly today: string;
  readonly cost: RegularRow | null;
  readonly back: string;
}) {
  const router = useRouter();
  const [name, setName] = useState(cost?.name ?? "");
  const [kind, setKind] = useState<CostKind | "">(cost?.category ?? "");
  const [amount, setAmount] = useState(inField(cost?.cents));
  const [every, setEvery] = useState<Every>(cost?.every ?? "month");
  const [nextOn, setNextOn] = useState(cost?.nextOn ?? "");
  const [over, setOver] = useState(cost?.endedOn != null);
  const [endedOn, setEndedOn] = useState(cost?.endedOn ?? today);
  const [tried, setTried] = useState(false);
  const { busy, wrong, run } = useCall();
  const typed = centsOf(amount);
  const wrongs = {
    name: name.trim() === "" ? "Give it a name, like Rent." : null,
    kind: kind === "" ? "What is it for?" : null,
    amount: typed === null || typed < 1 ? "Type an amount, like $2,400." : null,
    nextOn: nextOn === "" ? "Choose the next day on which you pay it." : null,
    endedOn: over && endedOn === "" ? "Choose its last day." : null,
  };
  const show = (key: keyof typeof wrongs) => (tried ? wrongs[key] : null);
  const aWeek =
    typed !== null && kind !== "" && !NO_COST.includes(kind)
      ? shopCostsFor([{ name, amountCents: cents(typed), every }], 7)
      : null;
  const isNewPrice =
    cost?.keepsPast === true && typed !== null && (typed !== cost.cents || every !== cost.every);
  const leave = () => {
    router.push(back);
    router.refresh();
  };
  return (
    <form
      style={{ maxWidth: 620 }}
      onSubmit={(e) => {
        e.preventDefault();
        setTried(true);
        if (Object.values(wrongs).some(Boolean) || typed === null || kind === "") return;
        void run(async () => {
          await askApi(saveRegularCost, {
            params: { shop },
            body: {
              id: cost?.id ?? null,
              name: name.trim(),
              category: kind,
              cents: typed,
              every,
              nextOn,
              endedOn: over ? endedOn : null,
            },
          });
          leave();
        });
      }}
    >
      <Stack gap={18}>
        <Grid cols={[1, 2]} gap={14}>
          <Field
            label="What"
            maxLength={120}
            placeholder="Rent"
            value={name}
            onChange={(e) => setName(e.target.value)}
            wrong={show("name")}
          />
          <Select
            label="For"
            value={kind}
            onChange={(e) => {
              const next = e.target.value as CostKind | "";
              if (name.trim() === "" && next !== "") setName(w.costName(next));
              setKind(next);
            }}
            options={[
              { value: "", label: "Choose" },
              ...kindOptions(cost?.category ?? "")
                .filter((k) => k !== "equipment" && k !== "green")
                .map((k) => ({ value: k, label: w.costName(k) })),
            ]}
            wrong={show("kind")}
          />
        </Grid>
        <Grid cols={2} gap={14}>
          <Field
            label="Amount"
            inputMode="decimal"
            placeholder="$2,400"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            wrong={show("amount")}
          />
          <Select
            label="How often"
            value={every}
            onChange={(e) => setEvery(e.target.value as Every)}
            options={EVERY}
          />
        </Grid>
        <Field
          label={isNewPrice ? "The new amount is paid first on" : "Next time"}
          type="date"
          value={nextOn}
          onChange={(e) => setNextOn(e.target.value)}
          wrong={show("nextOn")}
        />
        {isNewPrice ? (
          <Muted>
            {nextOn === "" ? "The weeks before" : `The weeks before ${w.monthDay(nextOn)}`} keep the old
            amount, so past reviews stay right.
          </Muted>
        ) : null}
        {cost ? (
          <Check
            checked={over}
            onChange={(e) => setOver(e.target.checked)}
            sub="It then counts until its last day."
          >
            It is over
          </Check>
        ) : null}
        {over ? (
          <Field
            label="Last day"
            type="date"
            value={endedOn}
            onChange={(e) => setEndedOn(e.target.value)}
            wrong={show("endedOn")}
          />
        ) : null}
        {aWeek !== null && aWeek > 0 ? (
          <Note icon="chart" title={`About ${w.usd(aWeek)} a week`}>
            <span>It counts a little every day, and stands in the cash plan on the day you pay it.</span>
          </Note>
        ) : kind !== "" && NO_COST.includes(kind) ? (
          <Muted>This leaves the bank, so it is in the cash plan. It is not a cost of the shop.</Muted>
        ) : null}
        <Wrong>{wrong}</Wrong>
        <Row gap={10} wrap>
          <Button type="submit" busy={busy}>
            Save
          </Button>
          <ButtonLink look="second" to={back}>
            Cancel
          </ButtonLink>
          {cost ? (
            <Button
              look="danger"
              busy={busy}
              onClick={() =>
                void run(
                  async () => {
                    await askApi(deleteRegularCost, { params: { shop, id: cost.id } });
                    leave();
                  },
                  (error) =>
                    error.code === "too_late"
                      ? "It has bills already, so past weeks need it. Tick “It is over” and give its last day."
                      : null,
                )
              }
            >
              Typed by mistake
            </Button>
          ) : null}
        </Row>
      </Stack>
    </form>
  );
}
