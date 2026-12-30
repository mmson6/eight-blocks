import { createHash } from "node:crypto";
import { type Database, looksOf, withActor } from "@eightblocks/adapters";
import {
  addDays,
  atLocal,
  type Clock,
  closedDaysOf,
  hoursFromToday,
  type InWallet,
  localTime,
  oneByOne,
  type WalletCard,
  type WalletCards,
  type WalletsUse,
} from "@eightblocks/core";
import { coffeeField, walletWords } from "@eightblocks/words";
import type { Config } from "../config";

// Cards in the wallets of phones (App 5.10): their words, and who hears that one has changed. One look at what is true now, for every reason to
// look, as with the order on a lock screen (live-room.ts).

const system = { kind: "system" } as const;

export function makeWalletRoom({
  database,
  wallets,
  walletCards,
  clock,
  config,
}: {
  readonly database: Database;
  readonly wallets: WalletsUse;
  readonly walletCards: WalletCards;
  readonly clock: Clock;
  readonly config: Pick<Config, "webUrl" | "filesUrl">;
}) {
  async function inWords(it: InWallet): Promise<WalletCard> {
    const { order, shows, card } = it;
    const { shop } = order;
    const first = order.items[0]?.productId ?? "";
    const { look, code } = await withActor(database, system, async (trx) => ({
      look: (await looksOf(trx, first ? [first] : [])).get(first),
      code: (
        await trx.selectFrom("orders").select("pickup_code").where("id", "=", order.id).executeTakeFirst()
      )?.pickup_code,
    }));
    const { day } = localTime(clock.now(), shop.timeZone);
    const words = walletWords({
      number: order.number,
      shop: shop.name,
      slug: shop.slug,
      street: shop.street,
      town: shop.town,
      timeZone: shop.timeZone,
      note: shop.pickupNote,
      name: order.counterName,
      code: code ?? "",
      bags: order.items,
      week: hoursFromToday(shop, day),
      closed: closedDaysOf(shop),
      ...shows,
      today: day,
      web: config.webUrl,
    });
    return {
      serial: card.id,
      about: words.about,
      colors: coffeeField(look?.color),
      when: words.when,
      name: words.name,
      at: words.at,
      rows: words.rows,
      behind: words.behind,
      scan: words.scan,
      near: shop.at ? { lat: shop.at.lat, lng: shop.at.lng, says: words.near } : null,
      picture: look?.cut ? `${config.filesUrl}/${look.cut}` : null,
      opens: words.opens,
      until: shows.keptUntil ? atLocal(addDays(shows.keptUntil, 1), 0, shop.timeZone) : null,
      isOver: shows.face.is === "over",
    };
  }
  const print = (card: WalletCard): string =>
    createHash("sha256").update(JSON.stringify(card)).digest("base64url").slice(0, 22);
  const fileOf = (card: WalletCard) =>
    walletCards.appleFile(
      card,
      { at: `${config.webUrl}/v1/wallet`, word: wallets.wordOf(card.serial) },
      clock.now(),
    );

  async function refresh(orderId: string): Promise<void> {
    for (const it of await wallets.lookAll(orderId)) {
      const card = await inWords(it);
      if (!(await wallets.said(it, print(card)))) continue;
      if (it.card.wallet === "google") {
        if (walletCards.ready.google) await walletCards.keepAtGoogle(card);
        continue;
      }
      if (!walletCards.ready.apple) continue;
      for (const address of await wallets.phonesOf(it.card.id))
        if ((await walletCards.tellApple(address)) === "gone") await wallets.dropAddress(address);
    }
  }

  return {
    get ready() {
      return walletCards.ready;
    },
    /** The file that puts it into Apple Wallet. */
    async forApple(number: string): Promise<Uint8Array> {
      const it = await wallets.take(number, "apple");
      const card = await inWords(it);
      await wallets.said(it, print(card));
      return fileOf(card);
    },
    /** The address that puts it into Google Wallet. */
    async forGoogle(number: string): Promise<string> {
      const it = await wallets.take(number, "google");
      const card = await inWords(it);
      await walletCards.keepAtGoogle(card);
      await wallets.said(it, print(card));
      return walletCards.googleLink(card.serial, clock.now());
    },
    /** An iPhone asks for the card as it is now. `since`: it has the one of that moment. null: that one is still right. */
    async again(serial: string, since: Date | null): Promise<{ file: Uint8Array; at: Date } | null> {
      const it = await wallets.look(serial);
      const at = it.card.changedAt;
      // The phone counts in seconds.
      if (since && Math.floor(at.getTime() / 1000) <= Math.floor(since.getTime() / 1000)) return null;
      return { file: await fileOf(await inWords(it)), at };
    },
    refresh,
    /** The hours on some cards are over, and the next day stands there now. */
    async showWhatTurns(): Promise<number> {
      return oneByOne(await wallets.due(), async (id) => {
        await refresh(id);
        return 1;
      });
    },
  };
}
