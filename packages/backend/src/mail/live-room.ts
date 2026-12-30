import { createHash } from "node:crypto";
import {
  type Database,
  looksOf,
  phonesWithWidgets,
  teamWidgetsToWake,
  withActor,
} from "@eightblocks/adapters";
import {
  type Clock,
  type CoffeeColor,
  type LiveCardRecord,
  type LiveFace,
  type LiveMessage,
  type LivePhone,
  type LiveShows,
  type LockScreensUse,
  livePlace,
  type NoticeSender,
  type OnScreen,
  oneByOne,
} from "@eightblocks/core";
import { type LiveWords, liveSentence, liveWords } from "@eightblocks/words";
import type { Config } from "../config";

// The order on the lock screen (App C.1): its words, and who hears them. One look at what is true now, for every reason to look: the bag is ready,
// somebody has seen that they are there, the shop closes earlier, or simply a moment has passed.

/** What the app draws, and what our server sends. The same as `LiveCard` in the contracts. */
interface LiveCardShown {
  readonly place: string;
  readonly number: string;
  readonly key: string;
  readonly opens: string;
  /** Of the first coffee. The card on the lock screen of an iPhone has it. */
  readonly color: CoffeeColor;
  readonly now: LiveWords;
  readonly turns: string | null;
  readonly next: LiveWords | null;
}

/** For the app, which asks, and for our messages, which bring it. */
export const makeLiveCard =
  ({ database }: { readonly database: Database }) =>
  async (screen: OnScreen): Promise<LiveCardShown> => {
    const first = screen.order.items[0]?.productId ?? "";
    const looks = await withActor(database, { kind: "system" }, (trx) => looksOf(trx, first ? [first] : []));
    return liveCard(screen, looks.get(first)?.color ?? "straw");
  };
function liveCard({ order, bags, day, shows, key }: OnScreen, color: CoffeeColor): LiveCardShown {
  const { shop } = order;
  const about = {
    shop: shop.name,
    note: shop.pickupNote,
    name: order.counterName,
    bags,
    timeZone: shop.timeZone,
    today: day,
  };
  const words = (face: LiveFace) => liveWords(face, about);
  return {
    place: livePlace(order.number, day),
    number: order.number,
    key,
    opens: `/orders/${order.number}`,
    color,
    now: words(shows.now),
    turns: shows.turns?.toISOString() ?? null,
    next: shows.next && words(shows.next),
  };
}
const print = (card: LiveCardShown): string =>
  createHash("sha256").update(JSON.stringify(card)).digest("base64url").slice(0, 22);
const PLACE_ONLY = { card: null, opens: "", stale: null, title: "", body: "" } as const;

export function makeLiveRoom({
  database,
  lockScreens,
  notices,
  clock,
  config,
}: {
  readonly database: Database;
  readonly lockScreens: LockScreensUse;
  readonly notices: NoticeSender;
  readonly clock: Clock;
  readonly config: Pick<Config, "webUrl">;
}) {
  const messageOf = (card: LiveCardShown, shows: LiveShows): LiveMessage => ({
    place: card.place,
    card: JSON.stringify(card),
    opens: `${config.webUrl}${card.opens}`,
    stale: shows.turns,
    title: card.now.title,
    body: liveSentence(card.now),
  });

  /** An iPhone has an address for each card. Android has one for the phone, and the card has its place there. */
  const addressOf = (c: LiveCardRecord): string | null =>
    c.platform === "ios" ? c.token : (c.phone?.token ?? null);

  async function begin(record: LiveCardRecord, phone: LivePhone, card: LiveCardShown, shows: LiveShows) {
    const token = phone.platform === "ios" ? phone.liveToken : phone.token;
    if (!token || !notices.ready[phone.platform]) return;
    const result = await notices.live({ platform: phone.platform, token }, messageOf(card, shows), "begin");
    if (result === "gone") await lockScreens.end(record, "gone");
    else await lockScreens.said(record, print(card), shows.turns);
  }

  async function leave(record: LiveCardRecord, place: string, how: Parameters<typeof lockScreens.end>[1]) {
    const token = addressOf(record);
    // It has never begun, or the phone did not tell us where it is. It turns by itself, and the app takes it away when it opens.
    if (record.said !== null && token && notices.ready[record.platform])
      await notices.live({ platform: record.platform, token }, { place, ...PLACE_ONLY }, "end");
    await lockScreens.end(record, how);
  }

  /** The same words again are not sent. Only the moment at which we look once more may be another one. */
  async function change(record: LiveCardRecord, card: LiveCardShown, shows: LiveShows) {
    if (record.said === null) {
      if (record.phone) await begin(record, record.phone, card, shows);
      return;
    }
    // Apple's eight hours are almost over: away, and once more from the beginning.
    if (lockScreens.isOld(record)) {
      if (!record.phone?.liveToken) return lockScreens.said(record, record.said, shows.turns);
      if (record.token && notices.ready.ios)
        await notices.live(
          { platform: "ios", token: record.token },
          { place: card.place, ...PLACE_ONLY },
          "end",
        );
      await lockScreens.renew(record);
      return begin({ ...record, begunAt: clock.now() }, record.phone, card, shows);
    }
    const said = print(card);
    const token = addressOf(record);
    if (said === record.said || !token || !notices.ready[record.platform])
      // Without an address it cannot be told. When the phone sends one, we look again.
      return lockScreens.said(record, said === record.said || token ? said : record.said, shows.turns);
    const result = await notices.live({ platform: record.platform, token }, messageOf(card, shows), "change");
    if (result === "gone") await lockScreens.end(record, "gone");
    else await lockScreens.said(record, said, shows.turns);
  }

  const cardOf = makeLiveCard({ database });
  async function show(orderId: string): Promise<void> {
    for (const plan of await lockScreens.plan(orderId)) {
      for (const { card, how } of plan.leave) await leave(card, plan.place, how);
      if (!plan.screen) continue;
      const { order, day, shows } = plan.screen;
      const card = await cardOf(plan.screen);
      for (const record of plan.open) await change(record, card, shows);
      for (const phone of plan.begin) {
        const record = await lockScreens.begin(order.id, day, phone);
        if (record) await begin(record, phone, card, shows);
      }
    }
  }

  return {
    show,
    /** Every minute: the door opens or closes, three minutes without an answer, a bag whose first day has begun. */
    async showWhatTurns(): Promise<number> {
      return oneByOne(await lockScreens.due(), async (id) => {
        await show(id);
        return 1;
      });
    },
    /** One of our widgets shows what has just changed. An iPhone lets it happen two or three times an hour. */
    async wake(userId: string): Promise<void> {
      const phones = await withActor(database, { kind: "system" }, (trx) => phonesWithWidgets(trx, userId));
      for (const phone of phones) if (notices.ready[phone.platform]) await notices.wake(phone);
    },
    /** Every minute: something in a shop has changed, and somebody of its team has it on a screen of their phone. */
    async wakeTeams(): Promise<number> {
      const phones = await teamWidgetsToWake(database, clock.now());
      const reached = phones.filter((phone) => notices.ready[phone.platform]);
      return oneByOne(reached, async (phone) => {
        await notices.wake({ ...phone, app: "roaster" });
        return 1;
      });
    },
  };
}
