import {
  type CardSeen,
  cents,
  type DeclineReason,
  HelperSilent,
  NotSigned,
  type PaymentAbout,
  type PaymentGateway,
  type PaymentNews,
  type PaymentState,
} from "@hereabouts/core";
import Stripe from "stripe";

export interface StripeSettings {
  readonly secret: string;
  readonly publishable: string;
  readonly webhook: string;
}

/** Silence is another thing than a no: the same call can go out again later. */
export async function askStripe<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error) {
    if (
      error instanceof Stripe.errors.StripeConnectionError ||
      error instanceof Stripe.errors.StripeAPIError ||
      error instanceof Stripe.errors.StripeRateLimitError
    ) {
      throw new HelperSilent("Stripe", { cause: error });
    }
    throw error;
  }
}

/** Only reasons a person can do something about. Stripe asks that nobody is told more (docs/WORDS.md, part 4). */
const REASONS: Readonly<Record<string, DeclineReason>> = {
  incorrect_cvc: "wrong_numbers",
  invalid_cvc: "wrong_numbers",
  incorrect_zip: "wrong_numbers",
  incorrect_number: "wrong_numbers",
  invalid_number: "wrong_numbers",
  invalid_expiry_month: "wrong_numbers",
  invalid_expiry_year: "wrong_numbers",
  expired_card: "ran_out",
  insufficient_funds: "not_enough",
};

/**
 * Stripe. The browser sends a confirmation token, never a card number. We look at the card behind it, decide about
 * the discount, and then create and confirm the payment here
 * (https://docs.stripe.com/payments/finalize-payments-on-the-server).
 */
export function makeStripePayments(settings: StripeSettings): PaymentGateway {
  // Two tries more by itself, with the same key. A person waits at most 30 seconds (docs/FLOWS.md, part 6).
  const stripe = new Stripe(settings.secret, { maxNetworkRetries: 2, timeout: 30_000, telemetry: false });

  const ask = askStripe;
  const state = async (paymentId: string): Promise<PaymentState> =>
    ask(async () => stateOf(await stripe.paymentIntents.retrieve(paymentId, { expand: ["latest_charge"] })));

  return {
    browserKey: settings.publishable,
    scriptUrl: "https://js.stripe.com/endive/stripe.js",

    look: (cardToken) =>
      ask(async () => {
        const token = await stripe.confirmationTokens.retrieve(cardToken);
        return cardOf(token.payment_method_preview?.card);
      }),

    async pay(p) {
      const confirm = {
        confirmation_token: p.cardToken,
        return_url: p.returnUrl,
        use_stripe_sdk: true,
      } as const;
      const about = p.about as Record<string, string>;
      try {
        const intent = await ask(async () => {
          if (p.again) {
            await stripe.paymentIntents.update(p.again, { amount: p.amount, metadata: about });
            return stripe.paymentIntents.confirm(p.again, confirm, { idempotencyKey: p.key });
          }
          return stripe.paymentIntents.create(
            {
              ...confirm,
              amount: p.amount,
              currency: p.currency.toLowerCase(),
              confirm: true,
              automatic_payment_methods: { enabled: true },
              description: p.description.slice(0, 500),
              metadata: about,
              ...(p.customer ? { customer: p.customer } : {}),
            },
            { idempotencyKey: p.key },
          );
        });
        return stateOf(intent);
      } catch (error) {
        if (error instanceof Stripe.errors.StripeCardError && error.payment_intent) {
          return {
            paymentId: error.payment_intent.id,
            about: p.about,
            status: "declined",
            declinedBecause: reasonOf(error.decline_code, error.code),
          };
        }
        throw error;
      }
    },

    state,

    tries: (paymentId) =>
      ask(async () => {
        const list = await stripe.charges.list({ payment_intent: paymentId, limit: 20 });
        return list.data
          .map((c) => ({ at: new Date(c.created * 1000), amount: cents(c.amount), paid: c.paid }))
          .sort((a, b) => a.at.getTime() - b.at.getTime());
      }),

    async giveUp(paymentId) {
      try {
        await ask(() => stripe.paymentIntents.cancel(paymentId, { cancellation_reason: "abandoned" }));
        return "done";
      } catch (error) {
        if (error instanceof HelperSilent) throw error;
        // Stripe refuses to cancel what was paid or cancelled already. So we look.
        const now = await stripe.paymentIntents.retrieve(paymentId);
        if (now.status === "succeeded") return "was_paid";
        if (now.status === "canceled") return "done";
        throw error;
      }
    },

    refund: (r) =>
      ask(async () => {
        const refund = await stripe.refunds.create(
          { payment_intent: r.paymentId, amount: r.amount, metadata: { refundId: r.key } },
          { idempotencyKey: r.key },
        );
        return { id: refund.id, status: refund.status === "failed" ? "failed" : "sent" };
      }),

    async readNews(body, signature) {
      // Stripe signs what it says about us, about the accounts of the shops, and its short messages with three keys.
      for (const secret of settings.webhook.split(",")) {
        try {
          if (isShort(body)) {
            const note = await stripe.parseEventNotificationAsync(body, signature, secret.trim());
            const about = "related_object" in note ? note.related_object : null;
            return note.type.startsWith("v2.core.account") && about && "id" in about
              ? { eventId: note.id, kind: "account", accountId: String(about.id) }
              : { eventId: note.id, kind: "other" };
          }
          return newsOf(await stripe.webhooks.constructEventAsync(body, signature, secret.trim()));
        } catch (error) {
          if (!(error instanceof Stripe.errors.StripeSignatureVerificationError)) throw error;
        }
      }
      throw new NotSigned("This did not come from Stripe");
    },
  };
}

/** A message of the new kind names a thing and says nothing about it. */
function isShort(body: string): boolean {
  try {
    return (JSON.parse(body) as { object?: string }).object === "v2.core.event";
  } catch {
    return false;
  }
}

const cardOf = (
  card: { fingerprint?: string | null; brand?: string | null; last4?: string | null } | null | undefined,
): CardSeen => ({
  fingerprint: card?.fingerprint ?? null,
  brand: card?.brand ?? "card",
  last4: card?.last4 ?? "0000",
});

const reasonOf = (...codes: (string | null | undefined)[]): DeclineReason =>
  codes.map((c) => (c ? REASONS[c] : undefined)).find((r) => r !== undefined) ?? "ask_the_bank";

function stateOf(intent: Stripe.PaymentIntent): PaymentState {
  const about = intent.metadata as unknown as PaymentAbout;
  const charge = typeof intent.latest_charge === "string" ? null : intent.latest_charge;
  const card = charge?.payment_method_details?.card;
  const base = { paymentId: intent.id, about, ...(card ? { card: cardOf(card) } : {}) };
  switch (intent.status) {
    case "succeeded":
      return { ...base, status: "paid" };
    case "requires_action":
      return {
        ...base,
        status: "bank_asks",
        ...(intent.client_secret ? { browserSecret: intent.client_secret } : {}),
      };
    case "requires_payment_method":
    case "canceled":
      return {
        ...base,
        status: "declined",
        declinedBecause: reasonOf(intent.last_payment_error?.decline_code, intent.last_payment_error?.code),
      };
    default:
      return { ...base, status: "working" };
  }
}

const idOf = (x: string | { id: string } | null | undefined): string =>
  typeof x === "string" ? x : (x?.id ?? "");

function newsOf(event: Stripe.Event): PaymentNews {
  const eventId = event.id;
  switch (event.type) {
    case "payment_intent.succeeded":
    case "payment_intent.payment_failed":
    case "payment_intent.canceled":
      return { eventId, kind: "payment", paymentId: event.data.object.id };
    case "refund.updated":
    case "refund.failed": {
      const refund = event.data.object;
      const about = {
        eventId,
        kind: "refund",
        refundId: refund.id,
        ourId: refund.metadata?.refundId ?? null,
      } as const;
      if (refund.status === "succeeded") return { ...about, status: "arrived" };
      if (refund.status === "failed") return { ...about, status: "failed" };
      return { eventId, kind: "other" };
    }
    case "charge.dispute.created":
    case "charge.dispute.updated":
    case "charge.dispute.closed": {
      const d = event.data.object;
      return {
        eventId,
        kind: "dispute",
        disputeId: d.id,
        paymentId: idOf(d.payment_intent),
        amount: cents(d.amount),
        reason: d.reason,
        respondBy: new Date((d.evidence_details.due_by ?? event.created) * 1000),
        status: d.status === "won" ? "won" : d.status === "lost" ? "lost" : "open",
      };
    }
    case "account.updated": {
      const a = event.data.object;
      return { eventId, kind: "account", accountId: a.id };
    }
    case "payout.paid":
    case "payout.failed": {
      const p = event.data.object;
      return {
        eventId,
        kind: "payout",
        accountId: event.account ?? "",
        payoutId: p.id,
        ourId: p.metadata?.payoutId ?? null,
        attempt: Number(p.metadata?.attempt ?? 1),
        status: event.type === "payout.paid" ? "paid" : "failed",
        note: p.failure_message ?? null,
      };
    }
    default:
      return { eventId, kind: "other" };
  }
}
