import type { UnitOfWork } from "../../ports/unit-of-work";
import type { Clock } from "../../shared/clock";
import { localTime } from "../../shared/local-time";
import type { PlainDate } from "../../shared/plain-date";
import { SYSTEM } from "../../shared/who";
import { oneByOne } from "../one-by-one";
import type { Tx } from "../tx";

export interface TellingDeps {
  readonly unit: UnitOfWork<Tx>;
  readonly clock: Clock;
}

/** In hours of the place. After `until` it is too late for today. */
export interface Between {
  readonly from: number;
  readonly until: number;
}

export interface Morning {
  readonly tx: Tx;
  readonly marketId: string;
  readonly day: PlainDate;
  readonly now: Date;
}

/**
 * Once a day in each city, as soon as it is this hour there. All of it happens in one transaction with the note that it
 * did, so a server that dies in the middle leaves nothing half done, and two servers do not do it twice.
 */
export async function onceADay(
  { unit, clock }: TellingDeps,
  name: string,
  hours: Between,
  work: (m: Morning) => Promise<number>,
): Promise<number> {
  const now = clock.now();
  const markets = await unit.run(SYSTEM, (tx) => tx.telling.markets());
  return oneByOne(markets, async (market) => {
    const { day, minutes } = localTime(now, market.timeZone);
    if (minutes < hours.from * 60 || minutes >= hours.until * 60) return 0;
    return unit.run(SYSTEM, async (tx) =>
      (await tx.once(`${name}:${market.id}:${day}`)) ? work({ tx, marketId: market.id, day, now }) : 0,
    );
  });
}
