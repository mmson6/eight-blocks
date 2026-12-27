"use client";

import { Button, Note } from "@eightblocks/ui";
import { useEffect, useRef, useState } from "react";
import { appearance, type Elements, loadStripe, type StripeScript } from "./stripe";

export interface CardSettings {
  readonly browserKey: string;
  readonly scriptUrl: string;
}

/** Why a bank said no, in words that help (docs/WORDS.md, part 4). */
export const DECLINED: Readonly<Record<string, string>> = {
  not_enough: "Your bank says there is not enough on this card.",
  ran_out: "This card has ended. Please use another one.",
  wrong_numbers: "The security code does not fit this card. Please type it again.",
  ask_the_bank: "Your bank declined this card. Try another card or call the number on the back.",
};
export const whyDeclined = (because: string): string => DECLINED[because] ?? DECLINED.ask_the_bank ?? "";

/** Stripe's own fields. The number of a card is never in our page. */
export function CardFields({
  payment,
  total,
  kept,
  use = "once",
  onReady,
}: {
  readonly payment: CardSettings;
  /** Opens the cards that somebody keeps at Stripe. null: a guest, or Stripe did not answer. */
  readonly kept?: string | null;
  readonly total: number;
  /** Pay now, pay now and again later without them, only keep the card, or pay a bill, which a bank account can do, too. */
  readonly use?: "once" | "regular" | "keep" | "bill";
  readonly onReady: (stripe: StripeScript, elements: Elements) => void;
}) {
  const place = useRef<HTMLDivElement>(null);
  const made = useRef<Elements | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "failed">("loading");
  const [round, setRound] = useState(0);
  // biome-ignore lint/correctness/useExhaustiveDependencies: the fields are made once, the amount is told below
  useEffect(() => {
    let gone = false;
    setState("loading");
    loadStripe(payment.scriptUrl, payment.browserKey).then(
      (stripe) => {
        if (gone || !place.current) return;
        const elements = stripe.elements({
          ...(use === "keep" ? { mode: "setup" } : { mode: "payment", amount: Math.max(total, 50) }),
          ...(use === "regular" || use === "keep" ? { setupFutureUsage: "off_session" } : {}),
          // The server asks for the same (packages/adapters/src/services/stripe.ts).
          ...(use === "bill"
            ? {
                allowedPaymentMethodTypes: ["card", "us_bank_account"],
                paymentMethodOptions: { us_bank_account: { verification_method: "instant" } },
              }
            : {}),
          currency: "usd",
          appearance,
          ...(kept ? { customerSessionClientSecret: kept } : {}),
        });
        const card = elements.create("payment", { layout: "tabs" });
        card.mount(place.current);
        card.on("ready", () => {
          if (!gone) setState("ready");
        });
        made.current = elements;
        onReady(stripe, elements);
      },
      () => !gone && setState("failed"),
    );
    return () => {
      gone = true;
    };
  }, [round]);
  useEffect(() => {
    if (use !== "keep") made.current?.update({ amount: Math.max(total, 50) });
  }, [total, use]);
  return (
    <>
      <div ref={place} aria-busy={state === "loading"} style={{ minHeight: state === "failed" ? 0 : 172 }} />
      {state === "failed" ? (
        <Note kind="bad" title="The card fields did not load">
          <span>Check your connection. Nothing you typed is lost.</span>
          <div style={{ paddingTop: 8 }}>
            <Button look="second" small onClick={() => setRound((n) => n + 1)}>
              Try again
            </Button>
          </div>
        </Note>
      ) : null}
    </>
  );
}
