import { type MoneyToSend, type PayoutGateway, plainDate } from "@eightblocks/core";
import Stripe from "stripe";
import { askStripe as ask, type StripeSettings } from "./stripe";

/** At most ten letters arrive at an American bank. */
const ON_THE_STATEMENT = "EIGHT BLOCKS";

/**
 * The accounts of the shops (Stripe Connect). A shop is a "recipient": customers pay us, and we send the shop its part
 * (https://docs.stripe.com/connect/marketplace). Its money leaves only when we say so, on Wednesday mornings.
 */
export function makeStripePayouts(settings: Pick<StripeSettings, "secret">): PayoutGateway {
  const stripe = new Stripe(settings.secret, { maxNetworkRetries: 2, timeout: 30_000, telemetry: false });

  const payOut = async (o: MoneyToSend) => {
    const payout = await ask(() =>
      stripe.payouts.create(
        {
          amount: o.amount,
          currency: o.currency,
          description: o.description,
          statement_descriptor: ON_THE_STATEMENT,
          metadata: { payoutId: o.id, attempt: String(o.attempt) },
        },
        { stripeAccount: o.accountId, idempotencyKey: `payout:${o.id}:${o.attempt}` },
      ),
    );
    return {
      payoutId: payout.id,
      arrivesOn: plainDate(new Date(payout.arrival_date * 1000).toISOString().slice(0, 10)),
    };
  };

  return {
    formScriptUrl: "https://connect-js.stripe.com/v1.0/connect.js",

    async open(shop) {
      const account = await ask(() =>
        stripe.v2.core.accounts.create(
          {
            contact_email: shop.email,
            display_name: shop.name,
            // Their own page at Stripe, for the tax form in January. The bank and the tax number live there.
            dashboard: "express",
            identity: {
              country: shop.country.toLowerCase(),
              business_details: { registered_name: shop.name },
            },
            configuration: {
              recipient: { capabilities: { stripe_balance: { stripe_transfers: { requested: true } } } },
            },
            defaults: {
              responsibilities: { fees_collector: "application", losses_collector: "application" },
            },
            metadata: { roasteryId: shop.shopId },
          },
          { idempotencyKey: `account:${shop.key}` },
        ),
      );
      await ask(() =>
        stripe.balanceSettings.update(
          { payments: { payouts: { schedule: { interval: "manual" } } } },
          { stripeAccount: account.id, idempotencyKey: `manual:${shop.key}` },
        ),
      );
      return { accountId: account.id };
    },

    async form(accountId) {
      const session = await ask(() =>
        stripe.accountSessions.create({
          account: accountId,
          components: {
            account_onboarding: { enabled: true, features: { external_account_collection: true } },
          },
        }),
      );
      return { secret: session.client_secret };
    },

    async look(accountId) {
      const [account, banks] = await Promise.all([
        ask(() =>
          stripe.v2.core.accounts.retrieve(accountId, {
            include: ["configuration.recipient", "requirements"],
          }),
        ),
        ask(() => stripe.accounts.listExternalAccounts(accountId, { object: "bank_account", limit: 10 })),
      ]);
      const can = account.configuration?.recipient?.capabilities?.stripe_balance;
      const bank =
        banks.data.find((b) => "default_for_currency" in b && b.default_for_currency) ?? banks.data[0];
      return {
        canBePaid:
          can?.stripe_transfers?.status === "active" && can.payouts?.status !== "restricted" && bank != null,
        bankLast4: bank && "last4" in bank ? (bank.last4 ?? null) : null,
        asksForMore: (account.requirements?.entries ?? []).some(
          (r) => r.minimum_deadline.status !== "eventually_due",
        ),
      };
    },

    async send(o) {
      const transfer = await ask(() =>
        stripe.transfers.create(
          {
            amount: o.amount,
            currency: o.currency,
            destination: o.accountId,
            description: o.description,
            metadata: { payoutId: o.id },
          },
          { idempotencyKey: `transfer:${o.id}` },
        ),
      );
      return { transferId: transfer.id, ...(await payOut(o)) };
    },

    sendAgain: payOut,
  };
}
