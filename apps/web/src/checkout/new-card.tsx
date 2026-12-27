"use client";

import { keepCard } from "@eightblocks/contracts";
import { type ReactNode, useCallback, useRef } from "react";
import { askApi } from "../browser/api";
import { CardFields, type CardSettings, whyDeclined } from "./card-fields";
import type { Elements, StripeScript } from "./stripe";

export type NewCard = { readonly id: string } | { readonly wrong: string };

/** The fields for a card that is kept without paying now (Web 4.4, and "Use another" on 12.7). */
export function useNewCard(payment: CardSettings): {
  readonly fields: ReactNode;
  /** Its number at Stripe, or why it was not kept. An empty `wrong`: the fields say it themselves. */
  readonly keep: (key: string) => Promise<NewCard>;
} {
  const cards = useRef<{ stripe: StripeScript; elements: Elements } | null>(null);
  const ready = useCallback((stripe: StripeScript, elements: Elements) => {
    cards.current = { stripe, elements };
  }, []);
  const keep = async (key: string): Promise<NewCard> => {
    const card = cards.current;
    if (!card) return { wrong: "The card fields are not ready yet. One moment." };
    const { error } = await card.elements.submit();
    if (error) return { wrong: "" };
    const made = await card.stripe.createConfirmationToken({ elements: card.elements });
    if (!made.confirmationToken)
      return { wrong: made.error?.message ?? "The card fields did not answer. Please try again." };
    const answer = await askApi(keepCard, { body: { cardToken: made.confirmationToken.id } }, { key });
    if (answer.status === "kept") return { id: answer.cardId };
    if (answer.status === "declined") return { wrong: whyDeclined(answer.because) };
    // The bank asks its owner. When they come back, Stripe says which card it is.
    const { setupIntent } = await card.stripe.handleNextAction({ clientSecret: answer.browserSecret });
    const kept = setupIntent?.payment_method;
    return kept
      ? { id: typeof kept === "string" ? kept : kept.id }
      : { wrong: "Your bank could not confirm that it is you." };
  };
  return { keep, fields: <CardFields payment={payment} total={0} use="keep" onReady={ready} /> };
}
