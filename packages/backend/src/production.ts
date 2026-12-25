import {
  createDatabase,
  makeEasyPostLabels,
  makePostgresFeePlanReader,
  makeResendMailbox,
  makeSecrets,
  makeStripePayments,
  systemClock,
} from "@hereabouts/adapters";
import type { Config } from "./config";
import type { Outside } from "./container";

/** The real ones. Something that is missing stops the start and is named, so no order meets a gap. */
export function productionOutside(config: Config): Outside {
  const { stripe, easypost, resend } = config;
  const missing = [
    stripe ? null : "STRIPE_SECRET_KEY, STRIPE_PUBLISHABLE_KEY, STRIPE_WEBHOOK_SECRET",
    easypost ? null : "EASYPOST_API_KEY, EASYPOST_WEBHOOK_SECRET",
    resend ? null : "RESEND_API_KEY",
  ].filter((x) => x !== null);
  if (!stripe || !easypost || !resend) {
    throw new Error(
      `These settings are missing: ${missing.join("; ")}. docs/NEEDS_MIKE.md says where they come from`,
    );
  }
  const database = createDatabase(config.databaseUrl);
  return {
    config,
    clock: systemClock,
    secrets: makeSecrets(config.authSecret),
    database,
    feePlans: makePostgresFeePlanReader(database),
    payments: makeStripePayments(stripe),
    labels: makeEasyPostLabels(easypost),
    mailbox: makeResendMailbox({ key: resend, from: config.mail.from }),
    signInPlugins: undefined,
  };
}
