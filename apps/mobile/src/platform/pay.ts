import type * as Stripe from "./stripe-pay";

/**
 * Cards belong to Stripe. Against the pretend world (`pnpm demo`) they are only played, also on a phone: scripts/on.mjs says so when it
 * builds. In an app for people the played one is not even packed.
 */
const cards: typeof Stripe =
  process.env.EXPO_PUBLIC_PRETEND === "yes" ? require("./played-pay") : require("./stripe-pay");

export const { bankSendsBack, forgetPaying, PayHost, usePaying, useWallet } = cards;
