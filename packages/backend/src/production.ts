import {
  createDatabase,
  LONGEST_MS,
  makeCensusGeocoder,
  makeEasyPostLabels,
  makeLabelReader,
  makeNoticeSender,
  makePhoneCaller,
  makePictures,
  makePostgresFeePlanReader,
  makeR2Files,
  makeReceiptReader,
  makeResendLetters,
  makeResendMailbox,
  makeSecrets,
  makeSheets,
  makeShopify,
  makeSquare,
  makeStripeBank,
  makeStripeCards,
  makeStripePayments,
  makeStripePayouts,
  makeTheirStore,
  makeWalletCards,
  makeWebhookAlarm,
  makeWebPages,
  noLetters,
  systemClock,
} from "@eightblocks/adapters";
import type { Config } from "./config";
import type { Outside } from "./container";

/**
 * The real ones. Something that is missing stops the start and is named, so no order meets a gap. `waits`: somebody waits for a page, and
 * nobody for a job, so a job may ask the database longer.
 */
export function productionOutside(config: Config, waits: keyof typeof LONGEST_MS): Outside {
  const { stripe, easypost, resend, r2, alarmUrl } = config;
  const missing = [
    stripe ? null : "STRIPE_SECRET_KEY, STRIPE_PUBLISHABLE_KEY, STRIPE_WEBHOOK_SECRET",
    easypost ? null : "EASYPOST_API_KEY, EASYPOST_WEBHOOK_SECRET",
    resend ? null : "RESEND_API_KEY",
    r2 ? null : "R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY",
    alarmUrl ? null : "ALARM_URL",
  ].filter((x) => x !== null);
  if (!stripe || !easypost || !resend || !r2 || !alarmUrl) {
    throw new Error(
      `These settings are missing: ${missing.join("; ")}. docs/NEEDS_MIKE.md says where they come from`,
    );
  }
  const database = createDatabase(config.databaseUrl, { longestMs: LONGEST_MS[waits] });
  return {
    config,
    clock: systemClock,
    secrets: makeSecrets(config.authSecret),
    database,
    feePlans: makePostgresFeePlanReader(database),
    payments: makeStripePayments(stripe),
    payouts: makeStripePayouts(stripe),
    savedCards: makeStripeCards(stripe),
    labels: makeEasyPostLabels(easypost),
    mailbox: makeResendMailbox({ key: resend, from: config.mail.from }),
    files: makeR2Files({ ...r2, publicUrl: config.filesUrl }),
    pictures: makePictures(),
    alarm: makeWebhookAlarm(alarmUrl),
    geocoder: makeCensusGeocoder(),
    theirStore: makeTheirStore(),
    sheets: makeSheets(),
    labelReader: makeLabelReader(config.claude),
    receiptReader: makeReceiptReader(config.claude),
    letterBox: config.resendWebhook
      ? makeResendLetters({ key: resend, webhook: config.resendWebhook })
      : noLetters,
    salesSystems: {
      shopify: makeShopify(systemClock),
      square: makeSquare(config.square, systemClock),
    },
    bankFeed: makeStripeBank(config.bankAccounts ? stripe : null, systemClock),
    phone: makePhoneCaller(config.twilio),
    notices: makeNoticeSender(config.push),
    walletCards: makeWalletCards(config.wallets),
    webPages: makeWebPages(),
    signInPlugins: undefined,
  };
}
