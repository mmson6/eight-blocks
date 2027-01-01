import { type WalletShows, walletShows } from "../../orders/in-wallet";
import type { Secrets } from "../../ports/secrets";
import type { UnitOfWork } from "../../ports/unit-of-work";
import type { Clock } from "../../shared/clock";
import { NotFound, Refused } from "../../shared/refused";
import { SYSTEM } from "../../shared/who";
import { isOwnTest } from "../sample/shop";
import type { OrderRecord, Tx } from "../tx";
import { isAllHeld } from "./held";
import { isAsked } from "./one-trip";

// A pickup as a card in the wallet of a phone (App 5.10). Whoever has it needs neither our app nor a signal at the counter. The card is only a
// picture of the order: here is which card belongs to which order, who has it, and when it has to say something else.

export type WalletKind = "apple" | "google";
export interface WalletCardRecord {
  readonly id: string;
  readonly orderId: string;
  readonly wallet: WalletKind;
  readonly said: string | null;
  readonly changedAt: Date;
}
export interface WalletBook {
  of(orderId: string): Promise<readonly WalletCardRecord[]>;
  byId(id: string): Promise<WalletCardRecord | null>;
  /** The same one again, if there is one already. */
  make(orderId: string, wallet: WalletKind, at: Date): Promise<WalletCardRecord>;
  /** `at`: it says something else since then. null: the same words as before. */
  said(
    id: string,
    o: {
      readonly said: string;
      readonly at: Date | null;
      readonly turns: Date | null;
      readonly endedAt: Date | null;
    },
  ): Promise<void>;
  /** iPhones that have it. */
  phonesOf(id: string): Promise<readonly string[]>;
  /** true: it has the card since now. */
  keepPhone(o: {
    readonly id: string;
    readonly device: string;
    readonly address: string;
    readonly at: Date;
  }): Promise<boolean>;
  dropPhone(id: string, device: string): Promise<void>;
  /** Apple says that nobody is there anymore. */
  dropAddress(address: string): Promise<void>;
  /** The cards on this phone that say something else since then. null: we do not know this phone. */
  changedOn(device: string, since: Date | null): Promise<readonly WalletCardRecord[] | null>;
  /** Orders whose card shows hours that are over. */
  due(now: Date): Promise<readonly string[]>;
}

/** Everything that stands on a card, before anybody puts it into words. */
export interface InWallet {
  readonly card: WalletCardRecord;
  readonly order: OrderRecord;
  readonly shows: WalletShows;
}

interface Deps {
  readonly unit: UnitOfWork<Tx>;
  readonly clock: Clock;
  readonly secrets: Secrets;
}
const wordFor = (id: string) => `wallet:${id}`;

export function makeWallets({ unit, clock, secrets }: Deps) {
  async function seen(tx: Tx, order: OrderRecord, now: Date) {
    const held = await tx.stops.heldBack(order.id);
    const isStopped = isAllHeld(order.items, held);
    const shows = walletShows(order, order.shop, isStopped, now);
    // One of two coffees was stopped, or nobody can make it. They come for the other one, so the card names only that.
    const items = order.items.filter((i) => !held.includes(i.id) && !isAsked(i));
    return { order: items.length > 0 ? { ...order, items } : order, shows };
  }
  const look = async (tx: Tx, card: WalletCardRecord, now: Date): Promise<InWallet> => ({
    card,
    ...(await seen(tx, await tx.orders.get({ id: card.orderId }), now)),
  });

  return {
    /** The word with which an iPhone proves that it has this card. It stands on the card itself, and nowhere with us. */
    wordOf: (id: string): string => secrets.sign(wordFor(id)),
    isWordOf: (word: string, id: string): boolean => secrets.readSigned(word) === wordFor(id),

    /** Somebody presses "Add to Apple Wallet" or the other one. */
    take: (number: string, wallet: WalletKind): Promise<InWallet> =>
      unit.run(SYSTEM, async (tx) => {
        const now = clock.now();
        const order = await tx.orders.get({ number });
        const { shows } = await seen(tx, order, now);
        if (isOwnTest(order) || shows.face.is === "over")
          throw new Refused("too_late", { status: order.status });
        return { card: await tx.wallets.make(order.id, wallet, now), order, shows };
      }),

    /** What the card with this number says now. */
    look: (id: string): Promise<InWallet> =>
      unit.look(SYSTEM, async (tx) => {
        const card = await tx.wallets.byId(id);
        if (!card) throw new NotFound("order");
        return look(tx, card, clock.now());
      }),
    /** Both cards of an order, also one that was over: a wrong tap at the counter brings it back. */
    lookAll: (orderId: string): Promise<readonly InWallet[]> =>
      unit.look(SYSTEM, async (tx) => {
        const now = clock.now();
        const all: InWallet[] = [];
        for (const card of await tx.wallets.of(orderId)) all.push(await look(tx, card, now));
        return all;
      }),
    /** `said`: a print of its words. true: they are others than before. */
    said: ({ card, shows }: InWallet, said: string): Promise<boolean> =>
      unit.run(SYSTEM, async (tx) => {
        const now = clock.now();
        const isNew = card.said !== null && card.said !== said;
        await tx.wallets.said(card.id, {
          said,
          at: isNew ? now : null,
          turns: shows.turns,
          endedAt: shows.face.is === "over" ? now : null,
        });
        return isNew;
      }),

    phonesOf: (id: string): Promise<readonly string[]> => unit.look(SYSTEM, (tx) => tx.wallets.phonesOf(id)),
    keepPhone: (id: string, device: string, address: string): Promise<boolean> =>
      unit.run(SYSTEM, async (tx) => {
        if (!(await tx.wallets.byId(id))) throw new NotFound("order");
        return tx.wallets.keepPhone({ id, device, address, at: clock.now() });
      }),
    dropPhone: (id: string, device: string): Promise<void> =>
      unit.run(SYSTEM, (tx) => tx.wallets.dropPhone(id, device)),
    dropAddress: (address: string): Promise<void> =>
      unit.run(SYSTEM, (tx) => tx.wallets.dropAddress(address)),
    changedOn: (device: string, since: Date | null): Promise<readonly WalletCardRecord[] | null> =>
      unit.look(SYSTEM, (tx) => tx.wallets.changedOn(device, since)),
    due: (): Promise<readonly string[]> => unit.look(SYSTEM, (tx) => tx.wallets.due(clock.now())),
  };
}
export type WalletsUse = ReturnType<typeof makeWallets>;
