// Bring a friend (Web 12.10, docs/PRODUCT.md, "Bringing a friend"): both get points when the friend has the first coffee.

/** So many friends in twelve months bring points to one person. After that only the friend gets them. */
export const FRIENDS_A_YEAR = 20;
/** So long a browser remembers whose link was opened. */
export const INVITE_KEPT_DAYS = 30;

const LONGEST = 20;

/**
 * The word at the end of the link, eightblocks.market/hi/dana. It is the first name, because that is what a friend knows, and
 * nothing more, because everybody can read it. Whoever comes second is "dana2". A name without our letters becomes "friend".
 */
export function inviteWord(name: string, isTaken: (word: string) => boolean): string {
  const first = name.trim().split(/\s+/)[0] ?? "";
  const plain = first
    .normalize("NFD")
    .replace(/[^a-zA-Z]/g, "")
    .toLowerCase()
    .slice(0, LONGEST);
  const word = plain.length >= 2 ? plain : "friend";
  if (!isTaken(word)) return word;
  for (let n = 2; ; n++) if (!isTaken(`${word}${n}`)) return `${word}${n}`;
}

export interface FirstPayment {
  /** The link is their own. */
  readonly isSender: boolean;
  /** The account, the email, the card or the address has had coffee through us before, or waits for some. */
  readonly knowsUs: boolean;
  /** Points for each of the two, as of today. */
  readonly points: number;
  /** Friends of the last twelve months. */
  readonly brought: number;
}
/** What a payment through a friend's link brings. Null: nothing, because this is nobody new. */
export function invitePoints(p: FirstPayment): { readonly friend: number; readonly sender: number } | null {
  if (p.isSender || p.knowsUs || p.points <= 0) return null;
  return { friend: p.points, sender: p.brought < FRIENDS_A_YEAR ? p.points : 0 };
}
