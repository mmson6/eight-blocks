import type { PulledOrder } from "../business/connected";
import type { BankFeed, BankLine } from "../ports/bank-feed";
import { HelperSilent } from "../ports/helper-silent";
import {
  type KeyProblem,
  type OpensWithKey,
  type SalesSystem,
  type SalesSystems,
  type SaysYesThere,
  SignedOut,
  type StoreKeys,
} from "../ports/sales-system";
import type { Clock } from "../shared/clock";
import { cents } from "../shared/money";

export interface FakeStore {
  name: string;
  orders: (PulledOrder & { readonly changedAt: Date })[];
  /** "out": the owner has thrown us out there. */
  now: "open" | "out" | "silent";
}

/** A shop system or a register with stores in memory. */
abstract class FakeStores implements SalesSystem {
  clock: Clock | null = null;
  /** So many orders in one answer. */
  most = Number.POSITIVE_INFINITY;
  /** Every question: which store, since when, and whether for names, too. */
  readonly asked: { readonly store: string; readonly since: Date; readonly people: boolean }[] = [];
  readonly stores = new Map<string, FakeStore>();
  readonly closed: string[] = [];
  /** The next question finds the key used up, although it says that it is good. A fresh one opens. */
  keyEndsEarly = false;
  private keys = 0;

  constructor(
    readonly called: "Shopify" | "Square",
    /** The one that answers when nobody has said which. */
    protected readonly usual: string,
  ) {}

  /** A store with nothing in it yet, or the one that is there. */
  store(externalId = this.usual): FakeStore {
    const here = this.stores.get(externalId) ?? { name: externalId, orders: [], now: "open" };
    this.stores.set(externalId, here);
    return here;
  }
  async renewed(externalId: string, keys: StoreKeys, atOnce = false) {
    if (!atOnce && (!this.clock || !keys.accessUntil || keys.accessUntil > this.clock.now())) return null;
    this.answer(externalId);
    return this.fresh(keys.refresh);
  }
  async orders(o: { externalId: string; since: Date; people: boolean }) {
    if (this.keyEndsEarly) {
      this.keyEndsEarly = false;
      throw new SignedOut(this.called);
    }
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

  protected fresh(refresh: string | null): StoreKeys {
    const accessUntil = this.clock ? new Date(this.clock.now().getTime() + 3_600_000) : null;
    return { access: `key_${++this.keys}`, accessUntil, refresh, refreshUntil: null };
  }
  protected answer(externalId: string): FakeStore {
    const store = this.store(externalId);
    if (store.now === "silent") throw new HelperSilent(this.called);
    if (store.now === "out") throw new SignedOut(this.called);
    return store;
  }
}

/** The register. The page on which the owner says yes stands on the stage (`apps/stage/src/consent.ts`). */
export class FakeRegister extends FakeStores implements SaysYesThere {
  works = true;
  /** Where the page of the stage sends people back to. */
  backTo = "http://localhost:3100/connected/square";

  askUrl(state: string): string {
    const url = new URL("/test/consent", this.backTo);
    url.search = new URLSearchParams({
      system: this.called,
      store: this.usual,
      state,
      back: this.backTo,
    }).toString();
    return url.toString();
  }
  async opened(query: Readonly<Record<string, string>>) {
    if (query.error || !query.code) return null;
    const store = this.answer(this.usual);
    return { externalId: this.usual, name: store.name, keys: this.fresh("again") };
  }
}

/** The store of a shop. The key "shpss_blue" with the ID "blue-app" opens it, unless `lacks` says what the owner has forgotten there. */
export class FakeOnlineStore extends FakeStores implements OpensWithKey {
  lacks: KeyProblem | null = null;

  storeAt(typed: string): string | null {
    const name = typed
      .trim()
      .toLowerCase()
      .replace(/^https?:\/\//, "")
      .split("/")[0];
    if (!name) return null;
    const store = name.includes(".") ? name : `${name}.myshopify.com`;
    return store.endsWith(".myshopify.com") ? store : null;
  }
  async withKey(o: { store: string; id: string; secret: string; people: boolean }) {
    this.answer(o.store);
    if (o.id !== "blue-app" || o.secret !== "shpss_blue") return "wrong_key";
    if (this.lacks && (this.lacks !== "no_names" || o.people)) return this.lacks;
    return this.fresh(`${o.id} ${o.secret}`);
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
  readonly shopify: FakeOnlineStore;
  readonly square: FakeRegister;
}
export const fakeSalesSystems = (): FakeSalesSystems => ({
  shopify: new FakeOnlineStore("Shopify", "blue-door.myshopify.com"),
  square: new FakeRegister("Square", "Blue Door Roasters"),
});
