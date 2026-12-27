"use client";

import type { Pays } from "@eightblocks/contracts";
import { Choices, Field, Stack } from "@eightblocks/ui";
import * as w from "@eightblocks/words";

export interface TermsTyped {
  readonly pays: Pays;
  /** Days after a delivery, as somebody typed them. */
  readonly days: string;
}
/** What the server takes, or null: the days are missing. */
export function termsOf(t: TermsTyped): { readonly pays: Pays; readonly payDays: number | null } | null {
  if (t.pays !== "delivery") return { pays: t.pays, payDays: null };
  const days = Number(t.days);
  return Number.isInteger(days) && days >= 1 && days <= 90 ? { pays: t.pays, payDays: days } : null;
}
export const DAYS_WRONG = "After how many days? 1 to 90.";

/** How an account pays. One that found the shop here always pays through us. */
export function PayTerms({
  value,
  onChange,
}: {
  readonly value: TermsTyped;
  readonly onChange: (next: TermsTyped) => void;
}) {
  return (
    <Stack gap={12}>
      <Choices
        name="pays"
        legend="How do they pay?"
        value={value.pays}
        onChange={(pays) => onChange({ ...value, pays })}
        options={[
          {
            value: "delivery",
            title: w.PAYS_SAYS.delivery,
            detail: "An invoice for each delivery, and they pay it like today",
          },
          {
            value: "month",
            title: w.PAYS_SAYS.month,
            detail: "One invoice, due on the first of the next month",
          },
          {
            value: "here",
            title: w.PAYS_SAYS.here,
            detail: "We collect it by card or bank transfer. You pay only that fee, no commission",
          },
        ]}
      />
      {value.pays === "delivery" ? (
        <Field
          label="Days until it is due"
          inputMode="numeric"
          maxLength={2}
          value={value.days}
          onChange={(e) => onChange({ ...value, days: e.target.value })}
        />
      ) : null}
    </Stack>
  );
}
