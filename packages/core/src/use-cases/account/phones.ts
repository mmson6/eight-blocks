import type { UnitOfWork } from "../../ports/unit-of-work";
import type { Clock } from "../../shared/clock";
import { SYSTEM } from "../../shared/who";
import type { Tx } from "../tx";

// Which phones show our notices, and which ones (App 1.12, 1.13, 8.17).

/** One switch for each kind of notice. */
export const PHONE_TOPICS = [
  "orders",
  "lock_screen",
  "runs_out",
  "at_its_best",
  "roast_days",
  "new_coffee",
  "offers",
] as const;
export type PhoneTopic = (typeof PHONE_TOPICS)[number];
/** News about an order is on, on its lock screen, too. Everything else waits until somebody asks for it, as both stores want it. */
export const SHOWN_AT_FIRST: Readonly<Record<PhoneTopic, boolean>> = {
  orders: true,
  lock_screen: true,
  runs_out: false,
  at_its_best: false,
  roast_days: false,
  new_coffee: false,
  offers: false,
};

export type Platform = "ios" | "android";

export interface Phones {
  /** One for each sign-in. A phone that somebody else used before is theirs now. */
  keep(o: {
    readonly sessionId: string;
    readonly userId: string;
    readonly platform: Platform;
    readonly token: string;
    /** With it an order appears on the lock screen of an iPhone by itself. */
    readonly liveToken: string | null;
    /** One of our widgets stands on a screen of it. */
    readonly hasWidget: boolean;
    readonly at: Date;
  }): Promise<void>;
  drop(sessionId: string): Promise<void>;
  answer(userId: string, topic: PhoneTopic, on: boolean, at: Date): Promise<void>;
}

export function makePhones({ unit, clock }: { readonly unit: UnitOfWork<Tx>; readonly clock: Clock }) {
  return {
    /** The app says it each time it opens. So we know which phones are still in use. */
    keep: (o: {
      readonly sessionId: string;
      readonly userId: string;
      readonly platform: Platform;
      readonly token: string;
      readonly liveToken: string | null;
      readonly hasWidget: boolean;
    }): Promise<void> => unit.run(SYSTEM, (tx) => tx.phones.keep({ ...o, at: clock.now() })),
    /** The phone does not let us show anything any more. */
    drop: (sessionId: string): Promise<void> => unit.run(SYSTEM, (tx) => tx.phones.drop(sessionId)),
    answer: (userId: string, topic: PhoneTopic, on: boolean): Promise<void> =>
      unit.run(SYSTEM, async (tx) => {
        const at = clock.now();
        await tx.phones.answer(userId, topic, on, at);
        // What stands there goes at once, and comes back at once.
        if (topic === "lock_screen") await tx.lockScreens.lookAgain(userId, at);
      }),
  };
}
