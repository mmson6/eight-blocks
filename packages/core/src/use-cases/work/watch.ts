import { windowsOn } from "../../orders/hold";
import type { UnitOfWork } from "../../ports/unit-of-work";
import type { Clock } from "../../shared/clock";
import { atLocal, localTime } from "../../shared/local-time";
import { type PlainDate, weekday } from "../../shared/plain-date";
import { SYSTEM } from "../../shared/who";
import type { MenuShop } from "../menu";
import { oneByOne } from "../one-by-one";
import type { Tx } from "../tx";

// What a shop would only notice when it is too late: a tablet that is dark while people wait, boxes without a label an hour before the mail
// comes, and a phone of the team that we are about to forget (docs/JOBS_AND_MESSAGES.md, part 2).

const MINUTE = 60_000;
export const WATCH = {
  /** We have not heard from it for so long. A ring goes to the phones after one minute already. */
  silentAfter: 5 * MINUTE,
  /** Somebody unlocks the door, switches the lights on, and then the tablet. */
  afterOpening: 15,
  beforeTheMail: 60,
  /** A phone that only shows notices is forgotten after sixty days. A week before it says so. */
  warnAfterDays: 53,
} as const;

export interface Watching {
  /** Tablets where people pick up, with their shops. */
  tablets(): Promise<
    readonly {
      readonly id: string;
      readonly shop: MenuShop;
      readonly addedAt: Date;
      readonly seenAt: Date | null;
      readonly toldOn: PlainDate | null;
    }[]
  >;
  toldSilent(deviceId: string, on: PlainDate): Promise<void>;
  /** Shops that have told us when the mail comes, and have boxes without a label that should leave by this day. */
  boxesWithoutLabel(now: Date): Promise<readonly { readonly shop: MenuShop; readonly boxes: number }[]>;
  phonesNotSeenSince(before: Date): Promise<readonly { readonly id: string }[]>;
  warned(deviceId: string, at: Date): Promise<void>;
}

interface Deps {
  readonly unit: UnitOfWork<Tx>;
  readonly clock: Clock;
}

/** Every minute. Once a day for each tablet, and never in the first quarter of an hour. */
export const makeWatchTablets =
  ({ unit, clock }: Deps) =>
  async (): Promise<number> => {
    const now = clock.now();
    const all = await unit.look(SYSTEM, (tx) => tx.watching.tablets());
    const dark = all.filter((t) => {
      const since = (t.seenAt ?? t.addedAt).getTime();
      if (now.getTime() - since < WATCH.silentAfter) return false;
      const { day, minutes } = localTime(now, t.shop.timeZone);
      if (t.toldOn === day) return false;
      return windowsOn(t.shop, day).some(
        (w) => minutes >= w.opens + WATCH.afterOpening && minutes < w.closes,
      );
    });
    return oneByOne(dark, (t) =>
      unit.run(SYSTEM, async (tx) => {
        const { day } = localTime(now, t.shop.timeZone);
        if (!(await tx.once(`tablet_silent:${t.id}:${day}`))) return 0;
        await tx.watching.toldSilent(t.id, day);
        await tx.outbox.add({ kind: "email", email: "tablet_is_silent", about: { deviceId: t.id, on: day } });
        return 1;
      }),
    );
  };

/** An hour before the mail comes, or before the shop closes if that is earlier. */
export const makeRemindLabels =
  ({ unit, clock }: Deps) =>
  async (): Promise<number> => {
    const now = clock.now();
    const waiting = await unit.look(SYSTEM, (tx) => tx.watching.boxesWithoutLabel(now));
    return oneByOne(waiting, ({ shop }) =>
      unit.run(SYSTEM, async (tx) => {
        const { day, minutes } = localTime(now, shop.timeZone);
        const comes = shop.mailComesAt;
        const noMail = weekday(day) === 0 || (await tx.shopping.mailHolidays(day)).includes(day);
        if (comes === null || noMail) return 0;
        // A shop that only sends boxes has no door that closes.
        const closes = shop.pickup ? Math.max(0, ...windowsOn(shop, day).map((w) => w.closes)) : comes;
        if (closes === 0) return 0;
        const by = Math.min(comes, closes);
        if (minutes < by - WATCH.beforeTheMail || minutes >= by) return 0;
        if (!(await tx.once(`no_label:${shop.id}:${day}`))) return 0;
        const mailAt = atLocal(day, comes, shop.timeZone).toISOString();
        await tx.outbox.add({
          kind: "email",
          email: "no_label_yet",
          about: { roasteryId: shop.id, on: day, mailAt },
        });
        return 1;
      }),
    );
  };

/** Every night: "Open the app once, or this phone hears nothing from Blue Door anymore." */
export const makeWarnPhones =
  ({ unit, clock }: Deps) =>
  async (): Promise<number> => {
    const now = clock.now();
    const before = new Date(now.getTime() - WATCH.warnAfterDays * 86_400_000);
    const old = await unit.look(SYSTEM, (tx) => tx.watching.phonesNotSeenSince(before));
    return oneByOne(old, ({ id }) =>
      unit.run(SYSTEM, async (tx) => {
        await tx.watching.warned(id, now);
        const on = now.toISOString().slice(0, 10);
        await tx.outbox.add({ kind: "email", email: "open_the_app_once", about: { deviceId: id, on } });
        return 1;
      }),
    );
  };
