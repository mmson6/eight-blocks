import {
  type BankLine,
  cents,
  gramsOf,
  type KeyProblem,
  type PulledOrder,
  plainDate,
} from "@eightblocks/core";
import { GivenWholesale } from "./given-wholesale";

type Now = "open" | "out" | "silent";
interface OrderWish {
  readonly id: string;
  /** "2027-04-13" */
  readonly on: string;
  /** Minutes after midnight. */
  readonly at?: number;
  readonly lines: readonly (readonly [name: string, quantity: number, cents: number])[];
  readonly place?: "counter" | "website";
  readonly email?: string;
  readonly person?: string;
  readonly mayWrite?: boolean;
  readonly gone?: boolean;
  readonly pickup?: boolean;
}

/** What stands in the store, the register and the bank of a roaster, for the pages that read them by themselves. */
export class GivenSources extends GivenWholesale {
  /** Orders in their store. One with a number that is there already changes it. `now`: "out" has thrown us out. */
  async theirOrders(o: {
    readonly source?: "shopify" | "square";
    readonly store?: string;
    readonly name?: string;
    readonly now?: Now;
    readonly orders?: readonly OrderWish[];
    /** So many orders fit into one answer. */
    readonly most?: number;
    /** What the owner has not done there yet when they make the key. */
    readonly lacks?: KeyProblem | null;
  }) {
    const { clock, salesSystems } = this.deps.outside;
    const system = salesSystems[o.source ?? "shopify"];
    const store = system.store(o.store);
    if (o.name) store.name = o.name;
    if (o.now) store.now = o.now;
    if (o.most) system.most = o.most;
    if (o.lacks !== undefined) salesSystems.shopify.lacks = o.lacks;
    for (const wish of o.orders ?? []) {
      const order: PulledOrder = {
        id: wish.id,
        on: plainDate(wish.on),
        minutes: wish.at ?? 600,
        place: wish.place ?? (o.source === "square" ? "counter" : "website"),
        isGone: wish.gone ?? false,
        email: wish.email ?? null,
        person: wish.person ?? null,
        mayWrite: wish.mayWrite ?? false,
        mailed: !wish.pickup && o.source !== "square",
        freePostage: false,
        lines: wish.lines.map(([name, quantity, amount]) => ({
          name,
          grams: gramsOf(name),
          category: "",
          quantity,
          cents: cents(amount),
        })),
      };
      store.orders = [...store.orders.filter((x) => x.id !== order.id), { ...order, changedAt: clock.now() }];
    }
    return {};
  }

  /** Lines of their bank account: id, day, amount in cents (below zero: it left) and what the bank writes. */
  async theirBank(o: {
    readonly account?: string;
    readonly name?: string;
    readonly now?: Now;
    readonly balance?: number | null;
    readonly lines?: readonly (readonly [id: string, on: string, amount: number, description: string])[];
    /** What the owner ticks in the window of the bank. */
    readonly picks?: readonly string[];
  }) {
    const { bankFeed } = this.deps.outside;
    const account = bankFeed.account(o.account);
    if (o.name) account.name = o.name;
    if (o.now) account.now = o.now;
    if (o.balance !== undefined) account.balance = o.balance;
    if (o.picks) bankFeed.picks = [...o.picks];
    account.lines = [
      ...account.lines,
      ...(o.lines ?? []).map(
        ([id, on, amount, description]): BankLine => ({ id, on: plainDate(on), amount, description }),
      ),
    ];
    return {};
  }

  /** We have no app at Square yet, and Stripe has not switched the banks on. */
  async cannotConnect({ all = true }: { readonly all?: boolean } = {}) {
    const { salesSystems, bankFeed } = this.deps.outside;
    salesSystems.square.works = !all;
    bankFeed.works = !all;
    return {};
  }
}
