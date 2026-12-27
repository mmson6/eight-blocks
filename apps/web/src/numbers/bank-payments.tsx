"use client";

import { type BankPage, CostKind, explainPayment } from "@eightblocks/contracts";
import { Button, Muted, Row, Select, Stack, Text } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { askApi } from "../browser/api";
import { useCall, Wrong } from "../browser/use-call";
import { paths } from "../paths";

type Payment = BankPage["payments"][number];
type Means = NonNullable<Payment["guess"]>;

const CHOICES = [
  { value: "", label: "Choose" },
  ...CostKind.options.map((k) => ({ value: k as string, label: w.costName(k) })),
  { value: "leave_out", label: "Not a cost" },
];

/** One payment after the other. What somebody says about a payee counts for all of them (Web 17.9). */
export function BankPayments({
  shop,
  payments,
  changes,
  today,
}: {
  readonly shop: string;
  readonly payments: readonly Payment[];
  readonly changes: boolean;
  readonly today: string;
}) {
  const [said, setSaid] = useState("");
  // Two payments of one payee are one question.
  const asked = payments.filter((p, i) => payments.findIndex((x) => x.name === p.name) === i || p.also === 0);
  return (
    <Stack gap={18}>
      <p role="status" className={said ? "t t--strong" : "sr-only"}>
        {said}
      </p>
      <ul className="file-names">
        {asked.map((p) => (
          <OnePayment key={p.id} shop={shop} payment={p} changes={changes} today={today} onSaid={setSaid} />
        ))}
      </ul>
      {changes ? (
        <Muted>We remember it. The next payment to the same name needs nothing from you.</Muted>
      ) : null}
    </Stack>
  );
}

function OnePayment({
  shop,
  payment: p,
  changes,
  today,
  onSaid,
}: {
  readonly shop: string;
  readonly payment: Payment;
  readonly changes: boolean;
  readonly today: string;
  readonly onSaid: (words: string) => void;
}) {
  const router = useRouter();
  const [as, setAs] = useState<string>(p.guess ?? "");
  const [tried, setTried] = useState(false);
  const { busy, wrong, run } = useCall();
  const save = () => {
    setTried(true);
    if (as === "") return;
    void run(
      async () => {
        const { also, askYears } = await askApi(explainPayment, {
          params: { shop, id: p.id },
          body: { as: as as Means },
        });
        if (askYears) return router.push(paths.shop(shop, "costs/add", { id: askYears }));
        const what = as === "leave_out" ? "not a cost" : `for ${w.costName(as).toLowerCase()}`;
        onSaid(
          `${p.name} is ${what}.${also > 0 ? ` So ${also === 1 ? "is the other payment" : `are the other ${w.numberWord(also)}`}.` : ""}`,
        );
        router.refresh();
      },
      (error) => (error.code === "changed_meanwhile" ? "Somebody has answered this already." : null),
    );
  };
  return (
    <li>
      <span className="file-names__name">
        <strong>{p.name}</strong>
        <small>
          {w.usd(p.cents)}, {w.when(p.on, today)}
          {p.also > 0 ? `, and ${w.count(p.also, "more payment", "more payments")}` : ""}
        </small>
        {p.description === p.name ? null : <small className="t--break">{p.description}</small>}
      </span>
      {changes ? (
        <Stack gap={8}>
          <Row gap={10}>
            <Select
              hideLabel
              label={`What ${p.name} was for`}
              value={as}
              onChange={(e) => setAs(e.target.value)}
              options={CHOICES}
              wrong={tried && as === "" ? "Say what it was for." : null}
            />
            <Button look="second" busy={busy} aria-label={`Save ${p.name}`} onClick={save}>
              Save
            </Button>
          </Row>
          <Wrong>{wrong}</Wrong>
        </Stack>
      ) : (
        <Text tone="muted">Nobody has said it yet</Text>
      )}
    </li>
  );
}
