import type { CallCounter } from "@eightblocks/adapters";
import type { Clock, Secrets } from "@eightblocks/core";

// "Please wait a few minutes" (docs/JOBS_AND_MESSAGES.md, part 6). Counted by address on the network. An address is a
// fingerprint that is another one every day, so nobody can be followed with it.

export interface Limit {
  readonly most: number;
  readonly per: "hour" | "day";
}

const LONG = { hour: 3_600_000, day: 86_400_000 } as const;
const beginning = (at: Date, per: Limit["per"]): Date =>
  new Date(Math.floor(at.getTime() / LONG[per]) * LONG[per]);

/** Everything, from one address, on one server, in a minute. */
const A_MINUTE = { looks: 300, changes: 60 };
/**
 * A full shop has one Wi-Fi for its tablets, its team and everybody who waits for a coffee. To us they are one address. Where somebody of a shop
 * works, there is room for that many more, for a day.
 */
const ROOM_OF_A_SHOP = 10;

export interface LimitDeps {
  readonly callCounter: CallCounter;
  readonly clock: Clock;
  readonly secrets: Pick<Secrets, "fingerprint">;
}

export function makeLimits({ callCounter, clock, secrets }: LimitDeps) {
  let minute = 0;
  let calls = new Map<string, number>();
  /** Networks in which somebody of a shop was signed in, and until when we remember it. In memory: a tablet asks every ten seconds. */
  const shops = new Map<string, number>();
  const roomOf = (address: string): number =>
    (shops.get(address) ?? 0) > clock.now().getTime() ? ROOM_OF_A_SHOP : 1;
  const keyOf = (what: string, address: string): string => {
    const day = clock.now().toISOString().slice(0, 10);
    return `${what}:${secrets.fingerprint(`${day}:${address}`).slice(0, 32)}`;
  };
  return {
    roomOf,
    /** Somebody of a shop works in this network. */
    sawShop(address: string): void {
      const now = clock.now().getTime();
      if (shops.size > 10_000) for (const [key, until] of shops) if (until <= now) shops.delete(key);
      shops.set(address, now + LONG.day);
    },
    /** Counts one call. False: that was one too many. It lives in memory, because it is asked for every call. */
    aMinute(address: string, changes: boolean): boolean {
      const now = Math.floor(clock.now().getTime() / 60_000);
      if (now !== minute) {
        minute = now;
        calls = new Map();
      }
      const add = (key: string): number => {
        const n = (calls.get(key) ?? 0) + 1;
        calls.set(key, n);
        return n;
      };
      const all = add(address);
      const room = roomOf(address);
      return (
        all <= A_MINUTE.looks * room && (!changes || add(`${address} changes`) <= A_MINUTE.changes * room)
      );
    },
    /** Counts it. False: that was one too many. */
    async allows(what: string, address: string, { most, per }: Limit): Promise<boolean> {
      const room = roomOf(address);
      return (await callCounter.count(keyOf(what, address), beginning(clock.now(), per))) <= most * room;
    },
    /** Does not count: is it full already? */
    async isFull(what: string, address: string, { most, per }: Limit): Promise<boolean> {
      return (
        (await callCounter.look(keyOf(what, address), beginning(clock.now(), per))) >= most * roomOf(address)
      );
    },
  };
}
export type Limits = ReturnType<typeof makeLimits>;

/** Cards that were refused, from one address. After that Stripe's own check would begin to doubt us. */
export const REFUSED_CARDS: Limit = { most: 10, per: "hour" };
/** Codes for one email address, whoever asks. */
export const SIGN_IN_CODES: Limit = { most: 5, per: "hour" };
