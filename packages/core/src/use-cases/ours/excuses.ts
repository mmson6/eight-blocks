import type { UnitOfWork } from "../../ports/unit-of-work";
import type { Clock } from "../../shared/clock";
import { localTime } from "../../shared/local-time";
import { addDays, type PlainDate } from "../../shared/plain-date";
import { NotFound, Refused } from "../../shared/refused";
import { SYSTEM } from "../../shared/who";
import { type ExcusedBecause, oldestExcuse } from "../quality/standings";
import type { Tx } from "../tx";
import type { Us } from "./log";

// A storm, or our own servers were down: what was promised for such a day counts for no shop of the city (Web 10.24, 13.3).

/** A storm is in the news before it comes. */
const AHEAD_DAYS = 7;

export function makeOurExcuses({ unit, clock }: { readonly unit: UnitOfWork<Tx>; readonly clock: Clock }) {
  const cityOf = async (tx: Tx, slug: string) => {
    const city = await tx.ourCities.get(slug);
    if (!city) throw new NotFound("city");
    return city;
  };
  return {
    excuse: (
      us: Us,
      o: {
        readonly city: string;
        readonly day: PlainDate;
        readonly why: ExcusedBecause;
        readonly because: string;
      },
    ): Promise<void> =>
      unit.run(SYSTEM, async (tx) => {
        const at = clock.now();
        const city = await cityOf(tx, o.city);
        const today = localTime(at, city.timeZone).day;
        if (o.day < oldestExcuse(today) || o.day > addDays(today, AHEAD_DAYS))
          throw new Refused("invalid_request", { field: "day" });
        await tx.standings.excuse(city.id, { day: o.day, why: o.why, by: us.email, at });
        await tx.ourLog.write({
          by: us.email,
          what: "day_excused",
          about: { kind: "market", id: city.slug },
          after: { day: o.day, why: o.why },
          because: o.because,
          at,
        });
      }),
    countAgain: (us: Us, o: { readonly city: string; readonly day: PlainDate }): Promise<void> =>
      unit.run(SYSTEM, async (tx) => {
        const city = await cityOf(tx, o.city);
        await tx.standings.countAgain(city.id, o.day);
        await tx.ourLog.write({
          by: us.email,
          what: "day_counts",
          about: { kind: "market", id: city.slug },
          before: { day: o.day },
          at: clock.now(),
        });
      }),
  };
}
