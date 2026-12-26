import type { PulledOrder } from "../business/connected";
import type { BankFeed, BankLine } from "../ports/bank-feed";
import { HelperSilent } from "../ports/helper-silent";
import { NotSigned } from "../ports/payment-gateway";
import { type SalesSystem, type SalesSystems, SignedOut, type StoreNews } from "../ports/sales-system";
import type { Clock } from "../shared/clock";
import { cents } from "../shared/money";

export interface FakeStore {
  name: string;
  orders: (PulledOrder & { readonly changedAt: Date })[];
  /** "out": the owner has thrown us out there. */
  now: "open" | "out" | "silent";
}

/**
 * A shop system or a register with stores in memory. The page on which the owner says yes stands on the stage
 * (`apps/stage/src/consent.ts`), and what comes back from there is signed with the word "fake".
 */
export class FakeSalesSystem implements SalesSystem {
  works = true;
  clock: Clock | null = null;
  /** So many orders in one answer. */
  most = Number.POSITIVE_INFINITY;
  /** Every question: which store, since when, and whether for names, too. */
  readonly asked: { readonly store: string; readonly since: Date; readonly people: boolean }[] = [];
  readonly stores = new Map<string, FakeStore>();
  readonly closed: string[] = [];
  private keys = 0;

  constructor(
    readonly called: "Shopify" | "Square",
    /** The one that answers when nobody has said which. */
    private readonly usual: string,
  ) {}

  /** A store with nothing in it yet, or the one that is there. */
  store(externalId = this.usual): FakeStore {
    const here = this.stores.get(externalId) ?? { name: externalId, orders: [], now: "open" };
    this.stores.set(externalId, here);
    return here;
  }

  storeAt(typed: string): string | null {
    if (this.called === "Square") return null;
    const name = typed
      .trim()
      .toLowerCase()
      .replace(/^https?:\/\//, "")
      .split("/")[0];
    if (!name) return null;
    const store = name.includes(".") ? name : `${name}.myshopify.com`;
    return store.endsWith(".myshopify.com") ? store : null;
  }
  askUrl(o: { store: string | null; state: string; backTo: string }): string {
    const url = new URL("/test/consent", o.backTo);
    url.search = new URLSearchParams({
      system: this.called,
      store: o.store ?? this.usual,
      state: o.state,
      back: o.backTo,
    }).toString();
    return url.toString();
  }
  async opened(query: Readonly<Record<string, string>>) {
    if (query.hmac !== "fake" || query.error || !query.code) return null;
    const externalId = query.shop ?? this.usual;
    const store = this.answer(externalId);
    return { externalId, name: store.name, keys: this.fresh() };
  }
  async renewed(externalId: string, keys: { readonly accessUntil: Date | null }) {
    if (!this.clock || !keys.accessUntil || keys.accessUntil > this.clock.now()) return null;
    this.answer(externalId);
    return this.fresh();
  }
  async orders(o: { externalId: string; since: Date; people: boolean }) {
    this.asked.push({ store: o.externalId, since: o.since, people: o.people });
    const { orders } = this.answer(o.externalId);
    const all = orders
      .filter((x) => x.changedAt >= o.since)
      .sort((a, b) => a.changedAt.getTime() - b.changedAt.getTime());
    const some = all.slice(0, this.most);
    const more = some.length < all.length;
    const last = some.at(-1);
    return {
      orders: some.map(({ changedAt: _, ...x }) =>
        o.people ? x : { ...x, email: null, person: null, mayWrite: false },
      ),
      until: more && last ? last.changedAt : (this.clock?.now() ?? o.since),
      more,
    };
  }
  async close(externalId: string): Promise<void> {
    this.answer(externalId);
    this.closed.push(externalId);
  }
  readNews(body: string, topic: string, signature: string): StoreNews | null {
    if (signature !== "fake") throw new NotSigned(this.called);
    const { store, email } = JSON.parse(body) as { store: string; email: string };
    if (topic === "shop/redact") return { kind: "forget_store", store };
    return { kind: topic === "customers/redact" ? "forget" : "asks", store, email };
  }

  private fresh() {
    const accessUntil = this.clock ? new Date(this.clock.now().getTime() + 3_600_000) : null;
    return { access: `key_${++this.keys}`, accessUntil, refresh: `again_${this.keys}`, refreshUntil: null };
  }
  private answer(externalId: string): FakeStore {
    const store = this.store(externalId);
    if (store.now === "silent") throw new HelperSilent(this.called);
    if (store.now === "out") throw new SignedOut(this.called);
    return store;
  }
}

export interface FakeAccount {
  name: string;
  lines: BankLine[];
  /** Null: this bank does not say it. */
  balance: number | null;
  now: "open" | "out" | "silent";
}

/** A bank with accounts in memory. Whoever opens its window picks the accounts in `picks`. */
export class FakeBankFeed implements BankFeed {
  works = true;
  readonly accounts = new Map<string, FakeAccount>();
  /** What the owner ticks in the window. */
  picks: string[] = ["bank_1"];
  readonly closed: string[] = [];
  private readonly sessions = new Map<string, string[]>();

  account(id = "bank_1"): FakeAccount {
    const here = this.accounts.get(id) ?? {
      name: `First Bank, Business Checking, ending ${id === "bank_1" ? "4412" : id.slice(-4)}`,
      lines: [],
      balance: 1_840_000,
      now: "open",
    };
    this.accounts.set(id, here);
    return here;
  }
  async begin() {
    const session = `bank_session_${this.sessions.size + 1}`;
    this.sessions.set(session, []);
    return { session, browserSecret: `${session}_secret` };
  }
  /** The owner has signed in at the bank, in the window. */
  signedIn(browserSecret: string): void {
    this.sessions.set(browserSecret.replace(/_secret$/, ""), [...this.picks]);
  }
  async opened(session: string) {
    return (this.sessions.get(session) ?? []).map((id) => {
      const account = this.account(id);
      account.now = "open";
      return { id, name: account.name };
    });
  }
  async lines(o: { account: string; since: string }) {
    return this.answer(o.account).lines.filter((l) => l.on >= o.since);
  }
  async balance(account: string) {
    const { balance } = this.answer(account);
    return balance === null ? null : cents(balance);
  }
  async close(account: string): Promise<void> {
    this.answer(account);
    this.closed.push(account);
  }
  private answer(id: string): FakeAccount {
    const account = this.account(id);
    if (account.now === "silent") throw new HelperSilent("bank");
    if (account.now === "out") throw new SignedOut("bank");
    return account;
  }
}

export interface FakeSalesSystems extends SalesSystems {
  readonly shopify: FakeSalesSystem;
  readonly square: FakeSalesSystem;
}
export const fakeSalesSystems = (): FakeSalesSystems => ({
  shopify: new FakeSalesSystem("Shopify", "blue-door.myshopify.com"),
  square: new FakeSalesSystem("Square", "Blue Door Roasters"),
});
