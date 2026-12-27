import type { SavedCards } from "@eightblocks/core";
import Stripe from "stripe";
import { askStripe, idOf, reasonOf, type StripeSettings } from "./stripe";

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

    openFields: (holder, { offerToKeep }) =>
      askStripe(async () => {
        const session = await stripe.customerSessions.create({
          customer: holder,
          components: {
            payment_element: {
              enabled: true,
              features: {
                payment_method_redisplay: "enabled",
                // Kept for the next time they pay here themselves. Nothing is ever charged without them. When the payment
                // itself says what the card is kept for, the box has to be away (docs/decisions/0019).
                ...(offerToKeep
                  ? { payment_method_save: "enabled", payment_method_save_usage: "on_session" }
                  : { payment_method_save: "disabled" }),
                payment_method_remove: "enabled",
              },
            },
          },
        });
        return { browserSecret: session.client_secret };
      }),

    add: async ({ key, holder, cardToken, returnUrl }) => {
      try {
        const setup = await askStripe(() =>
          stripe.setupIntents.create(
            {
              customer: holder,
              confirmation_token: cardToken,
              confirm: true,
              usage: "off_session",
              automatic_payment_methods: { enabled: true },
              return_url: returnUrl,
              use_stripe_sdk: true,
            },
            { idempotencyKey: key },
          ),
        );
        if (setup.status === "succeeded" && setup.payment_method)
          return { status: "kept", card: idOf(setup.payment_method) };
        if (setup.status === "requires_action")
          return { status: "bank_asks", browserSecret: setup.client_secret ?? "" };
        const { decline_code, code } = setup.last_setup_error ?? {};
        return { status: "declined", because: reasonOf(decline_code, code) };
      } catch (error) {
        if (error instanceof Stripe.errors.StripeCardError)
          return { status: "declined", because: reasonOf(error.decline_code, error.code) };
        throw error;
      }
    },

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
