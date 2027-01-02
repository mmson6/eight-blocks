import {
  type CardSeen,
  cents,
  type DeclineReason,
  type DisputeState,
  HelperSilent,
  type Movement,
  NotSigned,
  type PaymentAbout,
  type PaymentGateway,
  type PaymentNews,
  type PaymentState,
} from "@eightblocks/core";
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

/**
 * Stripe keeps its answer to a key for a day, also a no, and then it forgets the key. So with one key for good a transfer that was refused
 * in the morning is refused all day, and one whose answer got lost could go out twice on the next day
 * (https://docs.stripe.com/error-low-level). That is why money that leaves is looked for first, and each hour has a key of its own.
 */
export async function sentOnce<T>(
  key: string,
  find: () => Promise<T | undefined>,
  send: (idempotencyKey: string) => Promise<T>,
): Promise<T> {
  return (await find()) ?? send(`${key}:${new Date().toISOString().slice(0, 13)}`);
}

/** Only reasons a person can do something about. Stripe asks that nobody is told more. */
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
export function makeStripePayments(
  settings: StripeSettings,
  httpClient?: InstanceType<typeof Stripe.HttpClient>,
): PaymentGateway {
  // Two tries more by itself, with the same key. A person waits at most 30 seconds (docs/FLOWS.md, part 6).
  const stripe = new Stripe(settings.secret, {
    maxNetworkRetries: 2,
    timeout: 30_000,
    telemetry: false,
    ...(httpClient ? { httpClient } : {}),
  });

  const ask = askStripe;
  const state = async (paymentId: string): Promise<PaymentState> =>
    ask(async () => stateOf(await stripe.paymentIntents.retrieve(paymentId, { expand: ["latest_charge"] })));

  return {
    browserKey: settings.publishable,
    scriptUrl: "https://js.stripe.com/endive/stripe.js",

    look: (cardToken) =>
      ask(async () => {
        if (isWallet(cardToken)) return cardOf((await stripe.paymentMethods.retrieve(cardToken)).card);
        const token = await stripe.confirmationTokens.retrieve(cardToken);
        return cardOf(token.payment_method_preview?.card);
      }),

    // One PaymentIntent for one thing, made with a key that says what the thing is, and confirmed once for each card that somebody
    // tries (https://docs.stripe.com/payments/payment-intents). Two windows get the same one, and only one of them can pay it.
    async begin(p) {
      const about = p.about as Record<string, string>;
      const make = async (after: string): Promise<string> => {
        const key = [p.one, after, p.amount, p.customer ?? "nobody"].join(":");
        const intent = await ask(() =>
          stripe.paymentIntents.create(
            {
              amount: p.amount,
              currency: p.currency.toLowerCase(),
              // Which ways to pay a customer sees is a setting at Stripe. Only a bill can be paid from a bank account, and only one
              // that the bank confirms at once, so nobody waits days for two small deposits.
              ...(p.withBank
                ? {
                    allowed_payment_method_types: ["card", "us_bank_account"],
                    payment_method_options: { us_bank_account: { verification_method: "instant" } },
                  }
                : { automatic_payment_methods: { enabled: true } }),
              description: p.description.slice(0, 500),
              metadata: about,
              ...(p.customer ? { customer: p.customer } : {}),
              ...(p.keepForLater ? { setup_future_usage: "off_session" } : {}),
            },
            { idempotencyKey: key },
          ),
        );
        return intent.id;
      };
      const { again } = p;
      if (!again) return make("first");
      try {
        await ask(() => stripe.paymentIntents.update(again, { amount: p.amount, metadata: about }));
        return again;
      } catch (error) {
        if (!isOtherState(error)) throw error;
        // It is paid, or a bank is at it, and `charge` will say so. If it has ended, another one takes its place.
        const now = await ask(() => stripe.paymentIntents.retrieve(again));
        return now.status === "canceled" ? make(again) : again;
      }
    },
    async charge(paymentId, card) {
      try {
        const intent = await ask(() =>
          stripe.paymentIntents.confirm(
            paymentId,
            {
              ...(isWallet(card.cardToken)
                ? { payment_method: card.cardToken }
                : { confirmation_token: card.cardToken }),
              return_url: card.returnUrl,
              use_stripe_sdk: true,
            },
            { idempotencyKey: card.key },
          ),
        );
        return stateOf(intent);
      } catch (error) {
        // The other window was faster.
        if (isOtherState(error)) return state(paymentId);
        return declined(error);
      }
    },

    // https://docs.stripe.com/payments/place-a-hold-on-a-payment-method
    async setAside(p) {
      try {
        return stateOf(
          await ask(() =>
            stripe.paymentIntents.create(
              {
                amount: p.amount,
                currency: p.currency.toLowerCase(),
                customer: p.customer,
                payment_method: p.card,
                allowed_payment_method_types: ["card"],
                capture_method: "manual",
                off_session: true,
                confirm: true,
                description: p.description.slice(0, 500),
                metadata: p.about as Record<string, string>,
              },
              { idempotencyKey: p.key },
            ),
          ),
        );
      } catch (error) {
        // Somebody has taken the card away over there. No bank was asked.
        const isGone =
          error instanceof Stripe.errors.StripeInvalidRequestError &&
          (error.param === "payment_method" || error.param === "customer");
        if (isGone) return null;
        return declined(error);
      }
    },
    async take(paymentId) {
      try {
        await ask(() =>
          stripe.paymentIntents.capture(paymentId, undefined, { idempotencyKey: `take:${paymentId}` }),
        );
      } catch (error) {
        // It was taken a moment ago, or the bank has let it go. How it stands now says which.
        if (!(error instanceof Stripe.errors.StripeInvalidRequestError)) throw error;
      }
      return state(paymentId);
    },

    state,

    // https://docs.stripe.com/api/events/list
    undelivered: (before) =>
      ask(async () => {
        const until = Math.floor(before.getTime() / 1000);
        const list = await stripe.events.list({
          delivery_success: false,
          created: { gte: until - 86_400, lte: until },
          limit: 100,
        });
        return list.data.length;
      }),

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
        const now = await ask(() => stripe.paymentIntents.retrieve(paymentId));
        if (now.status === "succeeded") return "was_paid";
        if (now.status === "processing") return "working";
        if (now.status === "canceled") return "done";
        throw error;
      }
    },

    refund: (r) =>
      ask(async () => {
        const refund = await sentOnce(
          r.key,
          async () => {
            const before = await stripe.refunds.list({ payment_intent: r.paymentId, limit: 100 });
            return before.data.find((x) => x.metadata?.refundId === r.key);
          },
          (idempotencyKey) =>
            stripe.refunds.create(
              { payment_intent: r.paymentId, amount: r.amount, metadata: { refundId: r.key } },
              { idempotencyKey },
            ),
        );
        return { id: refund.id, status: refund.status === "failed" ? "failed" : "sent" };
      }),

    dispute: (disputeId) =>
      ask(async () => {
        const d = await stripe.disputes.retrieve(disputeId);
        return {
          disputeId: d.id,
          paymentId: idOf(d.payment_intent),
          amount: cents(d.amount),
          reason: d.reason,
          // Zero when the bank takes no answer.
          respondBy: d.evidence_details.due_by ? new Date(d.evidence_details.due_by * 1000) : null,
          status: DISPUTE_STATUS[d.status] ?? "open",
          moved: d.balance_transactions.reduce((all, t) => all + t.net, 0),
        };
      }),

    answerDispute: (disputeId, p) =>
      ask(async () => {
        await stripe.disputes.update(
          disputeId,
          {
            submit: true,
            evidence: {
              ...(p.customerName ? { customer_name: p.customerName } : {}),
              ...(p.customerEmail ? { customer_email_address: p.customerEmail } : {}),
              product_description: p.product,
              ...(p.shipped
                ? {
                    shipping_address: p.shipped.to,
                    shipping_carrier: p.shipped.carrier,
                    shipping_tracking_number: p.shipped.trackingNumber,
                    ...(p.shipped.on ? { shipping_date: p.shipped.on } : {}),
                  }
                : {}),
              uncategorized_text: p.text.slice(0, 20_000),
            },
          },
          { idempotencyKey: `answer:${disputeId}` },
        );
      }),

    acceptDispute: (disputeId) =>
      ask(async () => {
        await stripe.disputes.close(disputeId, undefined, { idempotencyKey: `accept:${disputeId}` });
      }),

    movements: (from, until) =>
      ask(async () => {
        const all: Movement[] = [];
        const list = stripe.balanceTransactions.list({
          created: { gte: seconds(from), lt: seconds(until) },
          limit: 100,
          expand: ["data.source"],
        });
        for await (const line of list) if (!line.type.includes("reserve")) all.push(movementOf(line));
        return all;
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

const seconds = (at: Date): number => Math.floor(at.getTime() / 1000);

/** A question before a dispute (`warning_…`) wants an answer too, and takes no money yet. */
const DISPUTE_STATUS: Readonly<Record<string, DisputeState["status"]>> = {
  needs_response: "open",
  warning_needs_response: "open",
  appeal_needs_response: "open",
  under_review: "sent",
  warning_under_review: "sent",
  appeal_under_review: "sent",
  won: "won",
  prevented: "won",
  warning_closed: "won",
  lost: "lost",
};

/** What a line of their list is about (https://docs.stripe.com/reports/balance-transaction-types). */
function movementOf(line: Stripe.BalanceTransaction): Movement {
  const about = typeof line.source === "string" ? null : line.source;
  const base = { id: line.id, at: new Date(line.created * 1000), amount: line.amount, fee: line.fee };
  const ours = (name: string): string | null =>
    about && "metadata" in about ? (about.metadata?.[name] ?? null) : null;
  switch (line.type) {
    case "charge":
    case "payment":
      return {
        ...base,
        kind: "payment",
        ref: about?.object === "charge" ? idOf(about.payment_intent) : null,
      };
    case "refund":
      return { ...base, kind: "refund", ref: ours("refundId") };
    case "payment_refund":
      return { ...base, kind: line.amount > 0 ? "refund_came_back" : "refund", ref: ours("refundId") };
    case "refund_failure":
      return { ...base, kind: "refund_came_back", ref: ours("refundId") };
    case "transfer":
      return { ...base, kind: "transfer", ref: ours("payoutId") };
    case "transfer_cancel":
    case "transfer_failure":
    case "transfer_refund":
      return { ...base, kind: "transfer_back", ref: ours("payoutId") };
    case "adjustment":
      return about?.object === "dispute"
        ? { ...base, kind: "dispute", ref: about.id }
        : { ...base, kind: "other", ref: null };
    case "stripe_fee":
    case "stripe_fx_fee":
    case "tax_fee":
      return { ...base, kind: "fee", ref: null };
    case "payout":
    case "payout_cancel":
    case "payout_failure":
      return { ...base, kind: "to_our_bank", ref: null };
    default:
      return { ...base, kind: "other", ref: null };
  }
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

/** The bank said no, and Stripe tells us which payment it was. Everything else is a mistake of ours. */
/** It is paid, or over: what we asked for is not possible anymore. */
const isOtherState = (error: unknown): boolean =>
  error instanceof Stripe.errors.StripeInvalidRequestError &&
  error.code === "payment_intent_unexpected_state";

function declined(error: unknown): PaymentState {
  if (error instanceof Stripe.errors.StripeCardError && error.payment_intent) {
    return {
      paymentId: error.payment_intent.id,
      about: error.payment_intent.metadata as unknown as PaymentAbout,
      status: "declined",
      declinedBecause: reasonOf(error.decline_code, error.code),
    };
  }
  throw error;
}

/**
 * The app gets one of these from Apple Pay and Google Pay before it opens a card sheet, and a confirmation token from everything else.
 * It names one card that belongs to nobody yet, so knowing one is worth nothing without the phone it came from.
 */
const isWallet = (cardToken: string): boolean => cardToken.startsWith("pm_");

export const reasonOf = (...codes: (string | null | undefined)[]): DeclineReason =>
  codes.map((c) => (c ? REASONS[c] : undefined)).find((r) => r !== undefined) ?? "ask_the_bank";

function stateOf(intent: Stripe.PaymentIntent): PaymentState {
  const about = intent.metadata as unknown as PaymentAbout;
  const charge = typeof intent.latest_charge === "string" ? null : intent.latest_charge;
  const card = charge?.payment_method_details?.card;
  const kept = intent.setup_future_usage === "off_session" || intent.capture_method === "manual";
  const base = {
    paymentId: intent.id,
    about,
    ...(card ? { card: cardOf(card) } : {}),
    ...(charge?.payment_method_details?.type === "us_bank_account" ? { paidWith: "bank" as const } : {}),
    ...(kept && intent.payment_method ? { keptCard: idOf(intent.payment_method) } : {}),
    ...(intent.client_secret ? { browserSecret: intent.client_secret } : {}),
  };
  switch (intent.status) {
    case "requires_capture":
      return { ...base, status: "set_aside" };
    case "succeeded":
      return { ...base, status: "paid" };
    case "requires_action":
      return { ...base, status: "bank_asks" };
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

export const idOf = (x: string | { id: string } | null | undefined): string =>
  typeof x === "string" ? x : (x?.id ?? "");

function newsOf(event: Stripe.Event): PaymentNews {
  const eventId = event.id;
  switch (event.type) {
    case "payment_intent.processing":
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
    case "charge.dispute.closed":
    case "charge.dispute.funds_withdrawn":
    case "charge.dispute.funds_reinstated":
      return { eventId, kind: "dispute", disputeId: event.data.object.id };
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
