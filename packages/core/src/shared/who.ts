/**
 * For whom something is done. The database shows and lets each of them change only what is theirs
 * (db/migrations/0003_row_level_security.sql), so every piece of work says for whom it is.
 *
 * - visitor: nobody signed in. Public pages only.
 * - user:    a signed-in person. Sees their own orders; if they work at a roastery, its data.
 * - guest:   someone who paid without an account, or opened the link in a receipt. Sees that one checkout.
 * - system:  our own trusted code: checkout, payment webhooks, the worker, admin tools.
 * - support: one of us, looking at one roastery's numbers. Only while an owner's permission runs
 *            (support_access), and without changing anything.
 * - numbers: the nightly job that prepares reviews and reminders. Sees amounts, never people.
 *            `system` cannot read a roastery's numbers at all (migration 0008).
 */
export type Who =
  | { readonly kind: "visitor" }
  | { readonly kind: "user"; readonly userId: string }
  | { readonly kind: "guest"; readonly checkoutId: string }
  | { readonly kind: "system" }
  | { readonly kind: "support"; readonly roasteryId: string }
  | { readonly kind: "numbers" };

export const VISITOR: Who = { kind: "visitor" };
export const SYSTEM: Who = { kind: "system" };
