import type { SavedCards } from "@hereabouts/core";
import Stripe from "stripe";
import { askStripe, type StripeSettings } from "./stripe";

/**
 * Cards that people keep, at Stripe. The card fields on the page show them, and Stripe asks there whether a new card is
 * to be kept (https://docs.stripe.com/payments/save-during-payment). A holder there has a number and no name.
 */
export function makeStripeCards(settings: Pick<StripeSettings, "secret">): SavedCards {
  const stripe = new Stripe(settings.secret, { maxNetworkRetries: 2, timeout: 20_000, telemetry: false });
  const cardsOf = async (holder: string) =>
    (await stripe.paymentMethods.list({ customer: holder, type: "card", limit: 20 })).data;
  return {
    newHolder: (key) =>
      askStripe(async () => (await stripe.customers.create({}, { idempotencyKey: key })).id),

    openFields: (holder) =>
      askStripe(async () => {
        const session = await stripe.customerSessions.create({
          customer: holder,
          components: {
            payment_element: {
              enabled: true,
              features: {
                payment_method_redisplay: "enabled",
                payment_method_save: "enabled",
                // Kept for the next time they pay here themselves. Nothing is ever charged without them.
                payment_method_save_usage: "on_session",
                payment_method_remove: "enabled",
              },
            },
          },
        });
        return { browserSecret: session.client_secret };
      }),

    list: (holder) =>
      askStripe(async () =>
        (await cardsOf(holder)).flatMap(({ id, card }) =>
          card
            ? [
                {
                  id,
                  brand: card.brand,
                  last4: card.last4,
                  endsMonth: card.exp_month,
                  endsYear: card.exp_year,
                },
              ]
            : [],
        ),
      ),

    remove: (holder, card) =>
      askStripe(async () => {
        if (!(await cardsOf(holder)).some((c) => c.id === card)) return false;
        await stripe.paymentMethods.detach(card);
        return true;
      }),

    forget: (holder) =>
      askStripe(async () => {
        await stripe.customers.del(holder);
      }),
  };
}
