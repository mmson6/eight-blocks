import { HelperSilent } from "../ports/helper-silent";
import type { WalletCard, WalletCards } from "../ports/wallet-cards";

/** Both wallets, as far as we see them: what Apple's phones are told, and what Google keeps. */
export class FakeWallets implements WalletCards {
  ready = { apple: true, google: true };
  readonly appleType = "pass.market.eightblocks.pickup";
  /** Three months after the day on which our tests begin. */
  appleUntil: Date | null = new Date("2027-07-15T00:00:00Z");
  silent = false;
  /** Phones that have thrown the card away. */
  readonly gone = new Set<string>();
  /** Which iPhones have heard that something is new, in order. */
  readonly told: string[] = [];
  readonly atGoogle = new Map<string, WalletCard>();
  /** Whoever opens it finds what stands on the card, and not the pack that Apple wants (`packages/adapters/src/services/apple-wallet.test.ts`). */
  async appleFile(card: WalletCard, asks: { readonly at: string; readonly word: string }) {
    return Buffer.from(JSON.stringify({ card, asks }));
  }
  async tellApple(address: string) {
    if (this.silent) throw new HelperSilent("Apple push");
    if (this.gone.has(address)) return "gone" as const;
    this.told.push(address);
    return "told" as const;
  }
  async keepAtGoogle(card: WalletCard) {
    if (this.silent) throw new HelperSilent("Google Wallet");
    this.atGoogle.set(card.serial, card);
  }
  googleLink(serial: string) {
    return `https://pay.google.com/gp/v/save/pretend.${serial}`;
  }
}
