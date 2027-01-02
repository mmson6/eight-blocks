import type { WalletCards } from "@eightblocks/core";
import { type AppleWallet, makeAppleWallet } from "./apple-wallet";
import { type GoogleWallet, makeGoogleWallet } from "./google-wallet";

export interface WalletSettings {
  readonly apple: AppleWallet | null;
  readonly google: GoogleWallet | null;
}
const notHere = (whose: string) => (): never => {
  throw new Error(`Cards for ${whose} are not set up`);
};

/** Both wallets. Without its settings one of them is not there, and nobody sees a button for it. */
export function makeWalletCards(
  { apple, google }: WalletSettings,
  now: () => Date = () => new Date(),
): WalletCards {
  const forApple = apple && makeAppleWallet(apple);
  const forGoogle = google && makeGoogleWallet(google, now);
  return {
    ready: { apple: forApple !== null, google: forGoogle !== null },
    appleType: apple?.passType ?? null,
    appleUntil: forApple?.until ?? null,
    appleFile: forApple?.appleFile ?? notHere("Apple Wallet"),
    tellApple: forApple?.tellApple ?? notHere("Apple Wallet"),
    keepAtGoogle: forGoogle?.keepAtGoogle ?? notHere("Google Wallet"),
    googleLink: forGoogle?.googleLink ?? notHere("Google Wallet"),
  };
}
