import {
  type BankPayment,
  costOf,
  leftWith,
  newest,
  OVERLAP_MINUTES,
  PULL_EVERY_MINUTES,
  type PulledOrder,
  payeeKey,
  payeeName,
  regularOf,
  SHOWN_DAYS,
  sortOut,
  speaksFrom,
} from "../../business/connected";
import { ASK_YEARS_FROM, type CostKind } from "../../business/costs";
import type { BankFeed } from "../../ports/bank-feed";
import { HelperSilent, orWithout } from "../../ports/helper-silent";
import { type KeyProblem, type SalesSystems, SignedOut, type StoreKeys } from "../../ports/sales-system";
import type { Secrets } from "../../ports/secrets";
import { atLocal, localTime } from "../../shared/local-time";
import { addDays } from "../../shared/plain-date";
import { ChangedMeanwhile, NotFound, Refused } from "../../shared/refused";
import type { Who } from "../../shared/who";
import { oneByOne } from "../one-by-one";
import type { Member } from "../orders/shop";
import { asPerson } from "../shop/coffees";
import type { Tx } from "../tx";
import { bringPulled, broughtOrder } from "./brought";
import type {
  BankMemory,
  ConnectedPlace,
  Connection,
  ConnectionSource,
  NewConnection,
  StoreKind,
} from "./connection-book";
import { type NumbersDeps, nextDue, type OpenNumbers } from "./open";
import { changing, looking } from "./typing";

// "Without typing" (Web 18.6): the shop system, the register and the bank of a roaster hand in their numbers every hour. We only
// read there. Asking the other company takes seconds, so it never happens while a transaction is open.

export interface ConnectionDeps extends NumbersDeps {
  readonly secrets: Secrets;
  readonly salesSystems: SalesSystems;
  readonly bankFeed: BankFeed;
}

const JOB: Who = { kind: "numbers" };
const MINUTE = 60_000;
/** The way to the other company and back. */
const ANSWER_WITHIN_MS = 20 * MINUTE;
/** What a source is known for. A shop system can run the register, too, and the other way round. */
const USUAL: Readonly<Record<StoreKind, ConnectedPlace>> = { shopify: "website", square: "counter" };

export function makeConnections(deps: ConnectionDeps) {
  const { unit, clock, secrets, salesSystems, bankFeed } = deps;
  const change = changing(deps);
  const look = looking(deps);
  const systemOf = (source: StoreKind) => salesSystems[source];

  const open = async (tx: Tx, c: NewConnection, keys: string | null) => {
    const now = clock.now();
    const running = await tx.connections.ofShop(c.shopId);
    const other = running.find(
      (r) => r.externalId !== c.externalId && r.places.some((p) => c.places.includes(p)),
    );
    // One place, one source. Otherwise every sale would count twice.
    if (other) throw new Refused("not_yours", { why: "place_is_taken", name: other.name });
    await tx.numbers.start(c.shopId, now);
    const id = await tx.connections.open(c, now);
    if (keys) await tx.connections.keepKeys(id, keys, now);
    await tx.outbox.add({ kind: "pull", about: { connectionId: id, shopId: c.shopId } });
    return id;
  };

  /** The keys of a connection, fresh. Saved at once: with some companies the old ones end here. `atOnce`: they did not open it. */
  async function keysOf(c: Connection & { readonly source: StoreKind }, atOnce = false): Promise<StoreKeys> {
    const sealed = await unit.look(asPerson({ userId: c.by, shopId: c.shopId }), (tx) =>
      tx.connections.keys(c.id),
    );
    const text = sealed ? secrets.unseal(sealed) : null;
    if (text === null) throw new SignedOut(c.source);
    const kept = readKeys(text);
    const fresh = await systemOf(c.source).renewed(c.externalId, kept, atOnce);
    if (!fresh) return kept;
    await unit.run(asPerson({ userId: c.by, shopId: c.shopId }), (tx) =>
      tx.connections.keepKeys(c.id, secrets.seal(writeKeys(fresh)), clock.now()),
    );
    return fresh;
  }

  /** What they sold since the last time, into the numbers of the shop. */
  async function pullOrders(c: Connection & { readonly source: StoreKind }): Promise<void> {
    const who = asPerson({ userId: c.by, shopId: c.shopId });
    const { timeZone } = await unit.look(who, (tx) => tx.numbers.shop(c.shopId));
    const since =
      c.readingFrom ??
      (c.pulledUntil
        ? new Date(c.pulledUntil.getTime() - OVERLAP_MINUTES * MINUTE)
        : new Date(atLocal(c.startsOn, 0, timeZone)));
    const read = ({ access }: StoreKeys) =>
      systemOf(c.source).orders({
        externalId: c.externalId,
        access,
        since,
        timeZone,
        people: c.takesPeople,
      });
    const { orders, until, more } = await read(await keysOf(c)).catch(async (error: unknown) => {
      // A key can end before its time, when somebody has changed something there. Only when a fresh one does not open it, we are out.
      if (!(error instanceof SignedOut)) throw error;
      return read(await keysOf(c, true));
    });
    // More changes in one second than fit into one go: we would ask for the same ones for ever.
    if (more && until <= since) throw new Error(`${c.source} does not get on from ${since.toISOString()}`);
    await change({ userId: c.by, shopId: c.shopId }, async (at) => {
      const { tx } = at;
      const now = await tx.connections.get(c.id);
      // Somebody has pressed "Disconnect" while we were asking.
      if (!now) return;
      for (const place of c.places) await bring(at, c, place, orders, more);
      await tx.connections.answered(c.id, until, more);
      if (more) await tx.outbox.add({ kind: "pull", about: { connectionId: c.id, shopId: c.shopId } });
    });
  }

  async function bring(
    at: OpenNumbers,
    c: Connection & { readonly source: StoreKind },
    place: ConnectedPlace,
    pulled: readonly PulledOrder[],
    more: boolean,
  ): Promise<void> {
    const { tx, now, today, shop } = at;
    const mine = pulled.filter((o) => o.place === place && o.on >= c.startsOn);
    const gone = new Set(mine.filter((o) => o.isGone).map((o) => o.id));
    const before = (await tx.connections.waiting(shop.id)).find(
      (w) => w.connectionId === c.id && w.place === place,
    );
    const all = newest(
      before?.orders ?? [],
      mine.map(({ place: _, isGone: __, ...o }) => o),
    ).filter((o) => !gone.has(o.id));
    const memory = await tx.numbers.fileMemory(shop.id, "sales", c.source);
    const coffees = at.book.facts.coffees.map((k) => ({
      id: k.id,
      name: k.name,
      sizes: k.sizes.map((s) => ({ grams: s.grams, price: s.price })),
    }));
    const sorted = sortOut(all, coffees, memory.names);
    // The first time the owner looks at what we took each name for, before any of it counts.
    const isNew = all.length > 0 && !(await tx.connections.isKnown(shop.id, c.source, place));
    const waits = isNew ? all : sorted.waits;
    await tx.connections.keepWaiting(c, place, waits, now);
    if (isNew) return;
    const orders = sorted.ready.flatMap(
      (o) => broughtOrder(o, sorted.means, { timeZone: shop.timeZone, today, people: c.takesPeople }) ?? [],
    );
    await bringPulled(at, c, place, orders, { gone: [...gone], firstWaiting: waits[0]?.on ?? null, more });
  }

  /** What left the bank since the last time, and how much is in it. */
  async function pullBank(c: Connection): Promise<void> {
    const m: Member = { userId: c.by, shopId: c.shopId };
    const { timeZone } = await unit.look(asPerson(m), (tx) => tx.numbers.shop(c.shopId));
    const today = localTime(clock.now(), timeZone).day;
    // Banks write down some payments days later, under the day on which they were made.
    const since = c.pulledUntil ? addDays(localTime(c.pulledUntil, timeZone).day, -10) : c.startsOn;
    const lines = await bankFeed.lines({ account: c.externalId, since, timeZone });
    const balance = await orWithout(() => bankFeed.balance(c.externalId), null);
    const payments = lines.flatMap((l): BankPayment[] => {
      const amount = leftWith(l.amount);
      return amount === null || l.on < c.startsOn || l.on > today
        ? []
        : [{ id: l.id, on: l.on, amount, description: l.description.trim() || "No name" }];
    });
    await change(m, async (at) => {
      const { tx, now } = at;
      if (!(await tx.connections.get(c.id))) return;
      const inAll = balance === null ? null : await tx.connections.balance(c, balance);
      if (inAll !== null) await tx.numbers.balance(c.shopId, today, inAll, c.by);
      const fresh = await tx.connections.addPayments(c, payments, now);
      await explain(at, m, fresh, await tx.connections.payees(c.shopId));
      await tx.connections.answered(c.id, now, false);
    });
  }

  /** What we can say by ourselves: it stands there already, it is the rent, or somebody has told us before. */
  async function explain(
    at: OpenNumbers,
    m: Member,
    payments: readonly (BankPayment & { readonly id: string })[],
    memory: BankMemory,
  ): Promise<{ readonly done: number; readonly fresh: ReadonlyMap<string, string> }> {
    const { tx, desk, now } = at;
    const taken = new Set(await tx.connections.taken(m.shopId));
    const costs = desk.expenses.map((e) => ({ id: e.id, paidOn: e.paidOn, amount: e.amount }));
    const regular = desk.regular.flatMap((r) => {
      const nextOn = nextDue(r, addDays(at.today, -20));
      return nextOn ? [{ ...r, nextOn }] : [];
    });
    /** Costs that were not here before, by their payment. */
    const fresh = new Map<string, string>();
    let done = 0;
    for (const p of payments) {
      const known = costOf(p, costs, taken);
      if (known) {
        taken.add(known.id);
        await tx.connections.settle(p.id, "known", known.id);
        done++;
        continue;
      }
      const isRegular = regularOf(p, regular);
      const said = memory[payeeKey(p.description)];
      if (!isRegular && said === "leave_out") {
        await tx.connections.settle(p.id, "not_a_cost", null);
        done++;
        continue;
      }
      const category = isRegular?.category ?? (said === "leave_out" ? undefined : said);
      if (!category) continue;
      const expenseId = await tx.numbers.saveExpense(
        m.shopId,
        {
          id: null,
          paidOn: p.on,
          paidTo: isRegular?.name ?? payeeName(p.description),
          category,
          amount: p.amount,
          note: null,
          lastsYears: null,
          regularId: isRegular?.id ?? null,
          receiptId: null,
        },
        m.userId,
        now,
      );
      taken.add(expenseId);
      fresh.set(p.id, expenseId);
      await tx.connections.settle(p.id, "a_cost", expenseId);
      done++;
    }
    return { done, fresh };
  }

  async function pull(id: string, by: string, shopId: string): Promise<void> {
    const now = clock.now();
    const who = asPerson({ userId: by, shopId });
    const c = await unit.run(who, async (tx) => {
      const isFirst = await tx.connections.begin(
        id,
        now,
        new Date(now.getTime() - PULL_EVERY_MINUTES * MINUTE),
      );
      return isFirst ? tx.connections.get(id) : null;
    });
    if (!c) {
      // They are not on the team any more, so the database shows them nothing.
      const isTheirs = await unit.look(JOB, (tx) => tx.connections.get(id));
      const may = await unit.look(who, (tx) => tx.connections.get(id));
      if (isTheirs && !may) await trouble(isTheirs, "left");
      return;
    }
    try {
      if (c.source === "bank") await pullBank(c);
      else await pullOrders({ ...c, source: c.source });
    } catch (error) {
      if (error instanceof SignedOut) return trouble(c, "signed_out");
      if (error instanceof HelperSilent) return trouble(c, "silent");
      if (error instanceof NotFound && error.what === "roastery") return trouble(c, "left");
      throw error;
    }
  }
  /** The page says so. An email goes out only when somebody has to do something, and once. */
  const trouble = (c: Connection, why: "silent" | "signed_out" | "left"): Promise<void> =>
    unit.run(JOB, async (tx) => {
      const isNew = await tx.connections.inTrouble(c.id, why, clock.now());
      if (isNew && why !== "silent")
        await tx.numbers.tell("source_stopped", c.shopId, { connection_id: c.id }, clock.now());
    });

  return {
    /** Which of them can be connected at all: for the others there is "Tell me when". For Shopify a shop makes a key itself. */
    works: (): Readonly<Record<Exclude<ConnectionSource, "shopify">, boolean>> => ({
      square: salesSystems.square.works,
      bank: bankFeed.works,
    }),

    /** The key that somebody has made in their own store. It is tried before anything is kept. */
    withKey: async (
      m: Member,
      o: {
        readonly store: string;
        readonly id: string;
        readonly secret: string;
        readonly places: readonly ConnectedPlace[];
        readonly people: boolean;
      },
    ): Promise<{ readonly shop: string }> => {
      const { shopify } = salesSystems;
      const no = (why: KeyProblem) =>
        new Refused("invalid_request", { field: why === "no_store" ? "store" : "key", why });
      const store = shopify.storeAt(o.store);
      if (store === null) throw no("no_store");
      // Whoever may not change anything here does not get to ask there.
      await look(m, async () => {});
      const keys = await shopify.withKey({ store, id: o.id, secret: o.secret, people: o.people });
      if (typeof keys === "string") throw no(keys);
      return begin(m, "shopify", { externalId: store, name: store, keys }, o);
    },

    /** "Connect". The answer is the page of Square on which the owner says yes. */
    ask: (m: Member, places: readonly ConnectedPlace[]): Promise<{ readonly url: string }> =>
      look(m, async () => {
        const { square } = salesSystems;
        if (!square.works) throw new NotFound("source");
        const until = clock.now().getTime() + ANSWER_WITHIN_MS;
        return {
          url: square.askUrl(
            secrets.sign(["connect", m.shopId, m.userId, places.join("+"), until].join(" ")),
          ),
        };
      }),

    /** The owner comes back from there. */
    finish: async (
      userId: string,
      query: Readonly<Record<string, string>>,
    ): Promise<{ readonly shop: string }> => {
      const [what, shopId = "", asked, places = "", until] = (
        secrets.readSigned(query.state ?? "") ?? ""
      ).split(" ");
      // The one who has asked comes back, and nobody else, and not with a link from last week.
      if (what !== "connect" || asked !== userId) throw new NotFound("link");
      if (Number(until) < clock.now().getTime()) throw new Refused("code_ended");
      const opened = await salesSystems.square.opened(query);
      if (!opened) throw new Refused("invalid_request", { why: "said_no" });
      return begin({ userId, shopId }, "square", opened, {
        places: places.split("+") as ConnectedPlace[],
        people: false,
      });
    },

    /** The window of the bank. `pass` proves later that this person has opened it for this shop. */
    askBank: async (m: Member): Promise<{ readonly browserSecret: string; readonly pass: string }> => {
      if (!bankFeed.works) throw new NotFound("source");
      const before = await look(m, async ({ tx }) =>
        (await tx.connections.ofShop(m.shopId)).find((c) => c.source === "bank"),
      );
      const { session, browserSecret } = await bankFeed.begin({
        shopId: m.shopId,
        before: before?.externalId ?? null,
      });
      return {
        browserSecret,
        pass: secrets.sign(["bank", session, m.shopId, m.userId].join(" ")),
      };
    },
    finishBank: async (m: Member, pass: string): Promise<{ readonly accounts: number }> => {
      const [what, session = "", shopId, userId] = (secrets.readSigned(pass) ?? "").split(" ");
      if (what !== "bank" || shopId !== m.shopId || userId !== m.userId) throw new NotFound("link");
      const accounts = await bankFeed.opened(session);
      if (accounts.length === 0) return { accounts: 0 };
      return change(m, async (at) => {
        for (const a of accounts)
          await open(
            at.tx,
            {
              shopId: m.shopId,
              source: "bank",
              externalId: a.id,
              name: a.name,
              places: [],
              takesPeople: false,
              startsOn: addDays(at.today, -SHOWN_DAYS),
              by: m.userId,
            },
            null,
          );
        return { accounts: accounts.length };
      });
    },

    /** What has come in stays. The key goes back to the other company, and ours is gone. */
    end: async (m: Member, id: string): Promise<void> => {
      const c = await look(m, async (at) => {
        const found = await at.tx.connections.get(id);
        if (found?.shopId !== m.shopId) throw new NotFound("connection");
        return found;
      });
      await giveBack(c, (work) => unit.look(asPerson(m), work));
      await unit.run(asPerson(m), async (tx) => {
        await tx.connections.end(id, clock.now());
        await tx.connections.dropKeys(id);
      });
    },

    /** One of them, at once: right after "Connect". */
    pullNow: async (id: string): Promise<void> => {
      const c = await unit.look(JOB, (tx) => tx.connections.get(id));
      if (c) await pull(id, c.by, c.shopId);
    },
    /** Every hour, one after the other. */
    pullAll: async (): Promise<number> => {
      const before = new Date(clock.now().getTime() - PULL_EVERY_MINUTES * MINUTE);
      const due = await unit.look(JOB, (tx) => tx.connections.due(before));
      return oneByOne(due, async (d) => {
        if (d.shopLeft) await endForGood(d.id);
        else await pull(d.id, d.by, d.shopId);
        return 1;
      });
    },

    // ---- what a payment was for (Web 17.9)

    /** The answer counts for this payment, for the others of the same payee that wait, and from now on. */
    explainPayment: (
      m: Member,
      id: string,
      as: CostKind | "leave_out",
    ): Promise<{ readonly also: number; readonly askYears: string | null }> =>
      change(m, async (at) => {
        const { tx, now } = at;
        const waits = await tx.connections.payments(m.shopId, "waits");
        const p = waits.find((x) => x.id === id);
        if (!p) throw new ChangedMeanwhile("payment");
        const key = payeeKey(p.description);
        // A check has no name, and nobody buys a roaster twice. That says nothing about the next payment.
        const isAlways = key !== "" && as !== "equipment";
        if (isAlways) await tx.connections.rememberPayee(m.shopId, key, as, now);
        const same = isAlways ? waits.filter((x) => x.id !== id && payeeKey(x.description) === key) : [];
        const { done, fresh } = await explain(at, m, [p, ...same], { [key]: as });
        return {
          also: Math.max(0, done - 1),
          /** The cost of a machine, on whose page one says how long it lasts. */
          askYears: as === "equipment" && p.amount >= ASK_YEARS_FROM ? (fresh.get(id) ?? null) : null,
        };
      }),
  };

  /** From the day on that no file covers yet. */
  function begin(
    m: Member,
    source: StoreKind,
    opened: { readonly externalId: string; readonly name: string; readonly keys: StoreKeys },
    wish: { readonly places: readonly ConnectedPlace[]; readonly people: boolean },
  ): Promise<{ readonly shop: string }> {
    const places = wish.places.length > 0 ? wish.places : [USUAL[source]];
    return change(m, async (at) => {
      const covered = at.desk.files
        .filter((f) => f.kind === "sales" && places.some((p) => p === f.place) && f.coversUntil !== null)
        .flatMap((f) => (f.coversUntil ? [f.coversUntil] : []))
        .sort()
        .at(-1);
      await open(
        at.tx,
        {
          shopId: m.shopId,
          source,
          externalId: opened.externalId,
          name: opened.name,
          places,
          takesPeople: wish.people,
          startsOn: speaksFrom(at.today, covered ?? null),
          by: m.userId,
        },
        secrets.seal(writeKeys(opened.keys)),
      );
      return { shop: at.shop.slug };
    });
  }

  async function giveBack(
    c: Connection,
    read: (work: (tx: Tx) => Promise<string | null>) => Promise<string | null>,
  ) {
    if (c.source === "bank") {
      await orWithout(() => bankFeed.close(c.externalId), undefined);
      return;
    }
    const sealed = await read((tx) => tx.connections.keys(c.id));
    const text = sealed ? secrets.unseal(sealed) : null;
    const { source } = c;
    if (text !== null)
      await orWithout(() => systemOf(source).close(c.externalId, readKeys(text)), undefined).catch(
        (error: unknown) => {
          // They have thrown us out before we could leave.
          if (!(error instanceof SignedOut)) throw error;
        },
      );
  }
  async function endForGood(id: string): Promise<void> {
    const c = await unit.look(JOB, (tx) => tx.connections.get(id));
    if (!c) return;
    await giveBack(c, (work) => unit.look(JOB, work));
    await unit.run(JOB, async (tx) => {
      await tx.connections.end(id, clock.now());
      await tx.connections.dropKeys(id);
    });
  }
}
export type Connections = ReturnType<typeof makeConnections>;

const writeKeys = (k: StoreKeys): string =>
  JSON.stringify([
    k.access,
    k.accessUntil?.toISOString() ?? null,
    k.refresh,
    k.refreshUntil?.toISOString() ?? null,
  ]);
const readKeys = (text: string): StoreKeys => {
  const [access, accessUntil, refresh, refreshUntil] = JSON.parse(text) as [
    string,
    string | null,
    string | null,
    string | null,
  ];
  return {
    access,
    accessUntil: accessUntil ? new Date(accessUntil) : null,
    refresh,
    refreshUntil: refreshUntil ? new Date(refreshUntil) : null,
  };
};
