"use client";

import { type CostKind, deleteCost, type ExpensePage, saveCost } from "@eightblocks/contracts";
import { Button, ButtonLink, Choices, Field, Grid, Inline, Muted, Row, Select, Stack } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { askApi } from "../browser/api";
import { useCall, Wrong } from "../browser/use-call";
import { paths } from "../paths";
import { centsOf, inField, wholeOf } from "./typed";

/** In the order in which a small roastery meets them. */
export const KINDS: readonly CostKind[] = [
  "repairs",
  "green",
  "bags_labels",
  "postage",
  "rent",
  "wages",
  "power_gas",
  "software",
  "phone_internet",
  "cleaning",
  "accountant",
  "insurance",
  "license",
  "marketing",
  "equipment",
  "loan_payback",
  "owner_pay",
  "other",
];
/** These have a page of their own. They stand in the list only when a payment is one already. */
const ELSEWHERE: readonly CostKind[] = ["loan_interest", "sales_tax", "income_tax"];
const LASTING_FROM = 50_000;
export type Every = "week" | "month" | "quarter" | "year";
export const EVERY: readonly { readonly value: Every; readonly label: string }[] = [
  { value: "week", label: w.EVERY.week },
  { value: "month", label: w.EVERY.month },
  { value: "quarter", label: w.EVERY.quarter },
  { value: "year", label: w.EVERY.year },
];
/** Not a machine, but paid at once and used for years all the same. */
const NEVER_LASTING: readonly CostKind[] = [
  "green",
  "bags_labels",
  "postage",
  "loan_payback",
  "owner_pay",
  "sales_tax",
  "income_tax",
  "loan_interest",
];
export const kindOptions = (now: CostKind | "") => [
  ...KINDS,
  ...(now !== "" && ELSEWHERE.includes(now) ? [now] : []),
];

export interface RegularBrief {
  readonly id: string;
  readonly name: string;
  readonly category: CostKind;
}
type CostTyped = Omit<ExpensePage, "id" | "category" | "cents"> & {
  readonly id: string | null;
  readonly category: CostKind | null;
  readonly cents: number | null;
};

/** One payment, once or again and again (Web 17.2). */
export function CostForm({
  shop,
  today,
  cost,
  regular,
  noPhoto,
  onPaper = null,
}: {
  readonly shop: string;
  readonly today: string;
  readonly cost: CostTyped;
  readonly regular: readonly RegularBrief[];
  /** There is a receipt already. */
  readonly noPhoto?: boolean;
  /** The receipt is not in dollars, so nothing is filled in. */
  readonly onPaper?: { readonly currency: string; readonly amount: number | null } | null;
}) {
  const router = useRouter();
  const billOf = (kind: CostKind | "") => regular.find((r) => r.category === kind)?.id;
  const [amount, setAmount] = useState(inField(cost.cents));
  const [paidOn, setPaidOn] = useState(cost.paidOn);
  const [paidTo, setPaidTo] = useState(cost.paidTo);
  const [kind, setKind] = useState<CostKind | "">(cost.category ?? "");
  const [note, setNote] = useState(cost.note ?? "");
  const [years, setYears] = useState(cost.lastsYears === null ? "" : String(cost.lastsYears));
  const [interest, setInterest] = useState("");
  const [how, setHow] = useState<string>(
    cost.regularId ?? (cost.id === null ? (billOf(cost.category ?? "") ?? "once") : "once"),
  );
  const [every, setEvery] = useState<Every>("month");
  const [tried, setTried] = useState(false);
  const { busy, wrong, run } = useCall();

  const cents = centsOf(amount);
  const ofInterest = interest.trim() === "" ? null : centsOf(interest);
  const canLast = kind !== "" && !NEVER_LASTING.includes(kind);
  const asksYears = canLast && how === "once" && (kind === "equipment" || (cents ?? 0) >= LASTING_FROM);
  const lasts = years.trim() === "" ? null : wholeOf(years);
  const isLoan = kind === "loan_payback";
  const wrongs = {
    amount: cents === null || cents < 1 ? "Type an amount, like $148.60." : null,
    paidOn: paidOn === "" ? "Choose a day." : null,
    paidTo: paidTo.trim() === "" ? "Who got the money?" : null,
    kind: kind === "" ? "What was it for?" : null,
    years:
      asksYears &&
      (years.trim() !== "" || kind === "equipment") &&
      (lasts === null || lasts < 1 || lasts > 30)
        ? "Type a number of years, 30 at most."
        : null,
    interest:
      isLoan && interest.trim() !== "" && (ofInterest === null || ofInterest > (cents ?? 0))
        ? "This is more than the payment."
        : null,
  };
  const show = (key: keyof typeof wrongs) => (tried ? wrongs[key] : null);
  const bills = regular.filter((r) => r.category === kind || r.id === cost.regularId);
  const leave = () => {
    router.push(paths.shop(shop, "costs", { month: (paidOn || today).slice(0, 7) }));
    router.refresh();
  };
  // A payment that is there already was paid once, or it is a bill of something regular.
  const ways = [
    ...bills.map((r) => ({
      value: r.id,
      title: `A bill of “${r.name}”`,
      detail: "You typed it as a regular cost. Each bill makes that number more exact.",
    })),
    { value: "once", title: "Once", detail: "Counts in the week you paid it" },
    ...(cost.id === null
      ? [
          {
            value: "again",
            title: "Again and again",
            detail: "Counts a little every day, and goes into the cash plan by itself",
          },
        ]
      : []),
  ];
  return (
    <form
      style={{ maxWidth: 620 }}
      onSubmit={(e) => {
        e.preventDefault();
        setTried(true);
        if (Object.values(wrongs).some(Boolean) || cents === null || kind === "") return;
        void run(async (key) => {
          await askApi(
            saveCost,
            {
              params: { shop },
              body: {
                id: cost.id,
                paidOn,
                paidTo: paidTo.trim(),
                category: kind,
                cents,
                note: note.trim() || null,
                lastsYears: asksYears ? lasts : null,
                regularId: how === "once" || how === "again" ? null : how,
                receiptId: cost.receiptId,
                every: how === "again" ? every : null,
                ...(isLoan ? { interestCents: ofInterest } : {}),
              },
            },
            { key },
          );
          leave();
        });
      }}
    >
      <Stack gap={18}>
        <Grid cols={2} gap={14}>
          <Field
            label="Amount"
            inputMode="decimal"
            placeholder="$148.60"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            help={
              onPaper
                ? `${onPaper.amount === null ? `The paper is in ${onPaper.currency}` : `The paper says ${w.inMoneyOf(onPaper.currency, onPaper.amount)}`}. How many dollars left your bank?`
                : undefined
            }
            wrong={show("amount")}
          />
          <Field
            label="Paid on"
            type="date"
            value={paidOn}
            onChange={(e) => setPaidOn(e.target.value)}
            help={paidOn > today ? "Still to come. It goes into the cash plan." : undefined}
            wrong={show("paidOn")}
          />
        </Grid>
        <Grid cols={[1, 2]} gap={14}>
          <Field
            label="Paid to"
            maxLength={120}
            value={paidTo}
            onChange={(e) => setPaidTo(e.target.value)}
            wrong={show("paidTo")}
          />
          <Select
            label="For"
            value={kind}
            onChange={(e) => {
              const next = e.target.value as CostKind | "";
              setKind(next);
              setHow(billOf(next) ?? "once");
            }}
            options={[
              { value: "", label: "Choose" },
              ...kindOptions(cost.category ?? "").map((k) => ({
                value: k,
                label: k === "loan_payback" ? "A loan" : w.costName(k),
              })),
            ]}
            wrong={show("kind")}
          />
        </Grid>
        {kind === "green" && cost.id === null ? (
          <Muted>
            For green coffee “Green arrived” is better:{" "}
            <Inline
              to={paths.shop(shop, "ahead/green/arrived", cost.receiptId ? { receipt: cost.receiptId } : {})}
            >
              type it there
            </Inline>{" "}
            and the pounds on your shelf are right, too.
          </Muted>
        ) : null}
        <Field label="Note" optional maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} />
        {ways.length > 1 ? (
          <Choices name="how" legend="How often" value={how} onChange={setHow} options={ways} />
        ) : null}
        {how === "again" ? (
          <Select
            label="It comes back"
            value={every}
            onChange={(e) => setEvery(e.target.value as Every)}
            options={EVERY}
          />
        ) : null}
        {asksYears ? (
          <Field
            label="How many years will it last?"
            optional={kind !== "equipment"}
            inputMode="numeric"
            help={
              kind === "equipment"
                ? "We count a part of it each week, so no single week looks terrible."
                : "If you use it for years, we count a part of it each week. Leave it empty to count all of it now."
            }
            value={years}
            onChange={(e) => setYears(e.target.value)}
            wrong={show("years")}
          />
        ) : null}
        {isLoan ? (
          <Field
            label="Of this, interest"
            optional
            inputMode="decimal"
            placeholder="$42"
            help="The bank’s statement says it. Only the interest is a cost, the rest pays back what you owe."
            value={interest}
            onChange={(e) => setInterest(e.target.value)}
            wrong={show("interest")}
          />
        ) : null}
        {kind === "owner_pay" ? (
          <Muted>It leaves the bank, so it is in the cash plan. It is not a cost: it is yours.</Muted>
        ) : null}
        <Wrong>{wrong}</Wrong>
        <Row gap={10} wrap>
          <Button type="submit" busy={busy}>
            Save
          </Button>
          {cost.id === null && !noPhoto ? (
            <ButtonLink look="second" to={paths.shop(shop, "costs/receipt")}>
              Take a photo instead
            </ButtonLink>
          ) : (
            <ButtonLink look="second" to={paths.shop(shop, "costs", { month: cost.paidOn.slice(0, 7) })}>
              Cancel
            </ButtonLink>
          )}
          {cost.id ? (
            <Button
              look="danger"
              busy={busy}
              onClick={() =>
                void run(async () => {
                  await askApi(deleteCost, { params: { shop, id: cost.id ?? "" } });
                  leave();
                })
              }
            >
              Take it off the list
            </Button>
          ) : null}
        </Row>
      </Stack>
    </form>
  );
}
