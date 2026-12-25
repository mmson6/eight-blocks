import { HelperSilent } from "../ports/helper-silent";
import type { DeclineReason } from "../ports/payment-gateway";
import type { CardAdded, SavedCard, SavedCards } from "../ports/saved-cards";

/** Cards whose bank says no before anything is charged. */
const NEVER_KEPT: Readonly<Record<string, DeclineReason>> = {
  "4000000000000002": "ask_the_bank",
  "4000000000000069": "ran_out",
  "4000000000000127": "wrong_numbers",
};

/**
 * Cards that people keep, in memory. The word for the browser names them, so the fake card fields (apps/stage) can show
 * them the way Stripe's own do: `cards_<holder>_<number>_<number>`.
 */
export class FakeCards implements SavedCards {
  silent = false;
  private readonly holders = new Map<string, Map<string, SavedCard>>();
  private readonly keys = new Map<string, string>();

  async newHolder(key: string): Promise<string> {
    this.answer();
    const before = this.keys.get(key);
    if (before) return before;
    const holder = `cus${this.holders.size + 1}`;
    this.keys.set(key, holder);
    this.holders.set(holder, new Map());
    return holder;
  }
  async openFields(holder: string, o: { readonly offerToKeep: boolean }): Promise<{ browserSecret: string }> {
    this.answer();
    const numbers = [...this.of(holder).keys()].map((id) => id.replace("pm_", ""));
    return { browserSecret: [o.offerToKeep ? "cards" : "kept", holder, ...numbers].join("_") };
  }
  async add(o: { holder: string; cardToken: string }): Promise<CardAdded> {
    this.answer();
    const number = o.cardToken.replace(/\D/g, "");
    const because = NEVER_KEPT[number];
    if (because) return { status: "declined", because };
    this.keep(o.holder, number);
    return { status: "kept", card: `pm_${number}` };
  }
  async list(holder: string): Promise<readonly SavedCard[]> {
    this.answer();
    return [...this.of(holder).values()];
  }
  async remove(holder: string, card: string): Promise<boolean> {
    this.answer();
    return this.of(holder).delete(card);
  }
  async forget(holder: string): Promise<void> {
    this.answer();
    this.holders.delete(holder);
  }
  /** The box "Save for next time" was ticked, and the payment went through. */
  keep(holder: string, number: string): void {
    this.of(holder).set(`pm_${number}`, {
      id: `pm_${number}`,
      brand: "visa",
      last4: number.slice(-4),
      endsMonth: 8,
      endsYear: 2029,
    });
  }
  /** How many holders there are. Somebody who left is not one of them. */
  get count(): number {
    return this.holders.size;
  }

  private of(holder: string): Map<string, SavedCard> {
    const cards = this.holders.get(holder);
    if (!cards) throw new Error(`Nobody has the number ${holder}`);
    return cards;
  }
  private answer() {
    if (this.silent) throw new HelperSilent("Stripe");
  }
}
