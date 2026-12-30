/** "Kept until", "Wed, Apr 28" */
export interface WalletLine {
  /** Its name in the card. The two wallets find it again by that. */
  readonly key: string;
  readonly label: string;
  readonly says: string;
}

/** A pickup as a card in the wallet of a phone (App 5.10), before it is made for one of the two. */
export interface WalletCard {
  /** Each card has its own, and it never changes. */
  readonly serial: string;
  /** "Pick up at Blue Door". A phone reads it out. */
  readonly about: string;
  /** What it stands on, and two colors of letters on that. */
  readonly colors: { readonly field: string; readonly ink: string; readonly soft: string };
  /** At the top: "Pick up", "Wed, Apr 21" */
  readonly when: WalletLine;
  readonly name: WalletLine;
  readonly at: WalletLine;
  /** Below it, two at most. */
  readonly rows: readonly WalletLine[];
  /** On the back. */
  readonly behind: readonly WalletLine[];
  /** What a camera at the counter reads, and what stands under it for somebody without one. */
  readonly scan: { readonly holds: string; readonly below: string };
  /** The phone shows the card by itself when it is close. */
  readonly near: { readonly lat: number; readonly lng: number; readonly says: string } | null;
  /** The address of a picture of the bag. A card without one still says everything. */
  readonly picture: string | null;
  /** The page of the order. */
  readonly opens: string;
  /** After this moment the phone puts it away by itself, also without a signal. */
  readonly until: Date | null;
  /** Picked up, cancelled, or stopped. */
  readonly isOver: boolean;
}

export interface WalletCards {
  /** Without its settings there is no button for that wallet. */
  readonly ready: { readonly apple: boolean; readonly google: boolean };
  /** The number under which Apple knows our cards. null: not set up. */
  readonly appleType: string | null;
  /** The file that an iPhone opens. `asks`: where it asks for a newer one, and the word with which it proves that it has this card. */
  appleFile(
    card: WalletCard,
    asks: { readonly at: string; readonly word: string },
    now: Date,
  ): Promise<Uint8Array>;
  /** The phone asks us again when it hears this. "gone": the card was thrown away there. */
  tellApple(address: string): Promise<"told" | "gone">;
  /** Keeps it at Google as it is now. A phone there hears of it from Google. */
  keepAtGoogle(card: WalletCard): Promise<void>;
  /** The address that puts a card into somebody's wallet, once Google has it. */
  googleLink(serial: string, now: Date): string;
  /** Apple believes our signature until then. After that no card changes any more, and no new one is taken. */
  readonly appleUntil: Date | null;
}
