import type { UnitOfWork } from "../../ports/unit-of-work";
import type { Clock } from "../../shared/clock";
import type { PlainDate } from "../../shared/plain-date";
import { Refused } from "../../shared/refused";
import { SYSTEM } from "../../shared/who";
import { mayHearOnPhone, type TeamTopic } from "../../team/who-rings";
import type { Platform } from "../account/phones";
import type { Tx } from "../tx";

// The phones of a team: which ones show our notices, on which days they were used in a shop, a day off, a vacation (roasters 8.7, 9.3).

export interface TeamPhones {
  keep(o: {
    readonly sessionId: string;
    readonly userId: string;
    readonly platform: Platform;
    readonly token: string;
    readonly timeZone: string | null;
    /** One of our widgets stands on it. */
    readonly hasWidget: boolean;
    readonly at: Date;
  }): Promise<void>;
  /** The app was open in this shop on this day. Also counts as use, so nobody forgets this phone. */
  used(sessionId: string, shopId: string, day: PlainDate, at: Date): Promise<void>;
  /** "Off today": this phone and this shop, until the next morning. */
  setOff(sessionId: string, shopId: string, day: PlainDate, isOff: boolean, at: Date): Promise<void>;
  setAlerts(
    shopId: string,
    userId: string,
    alerts: Readonly<Partial<Record<TeamTopic, boolean>>>,
    at: Date,
  ): Promise<void>;
  /** The page Today of the website is open in a browser of the shop, and can ring or not. */
  browserIs(sessionId: string, shopId: string, canRing: boolean, at: Date): Promise<void>;
  /** For all shops of this person. null: they are back. */
  setVacation(userId: string, until: PlainDate | null, at: Date): Promise<void>;
}

interface Deps {
  readonly unit: UnitOfWork<Tx>;
  readonly clock: Clock;
}

export function makeTeamPhones({ unit, clock }: Deps) {
  const today = (tx: Tx, shopId: string): Promise<PlainDate> => tx.shops.todayAt(shopId, clock.now());
  return {
    /** The app says it each time it opens. */
    keep: (o: {
      readonly sessionId: string;
      readonly userId: string;
      readonly platform: Platform;
      readonly token: string;
      readonly timeZone: string | null;
      readonly hasWidget: boolean;
    }): Promise<void> => unit.run(SYSTEM, (tx) => tx.teamPhones.keep({ ...o, at: clock.now() })),

    used: (sessionId: string, shopId: string): Promise<void> =>
      unit.run(SYSTEM, async (tx) =>
        tx.teamPhones.used(sessionId, shopId, await today(tx, shopId), clock.now()),
      ),

    offToday: (sessionId: string, shopId: string, isOff: boolean): Promise<void> =>
      unit.run(SYSTEM, async (tx) =>
        tx.teamPhones.setOff(sessionId, shopId, await today(tx, shopId), isOff, clock.now()),
      ),

    setAlerts: (
      m: { readonly userId: string; readonly shopId: string },
      alerts: Readonly<Partial<Record<TeamTopic, boolean>>>,
    ): Promise<void> =>
      unit.run(SYSTEM, async (tx) => {
        const role = await tx.team.roleOf(m.shopId, m.userId);
        const strange = Object.keys(alerts).find(
          (t) => role === null || !mayHearOnPhone(t as TeamTopic, role),
        );
        if (strange) throw new Refused("not_yours", { alert: strange });
        await tx.teamPhones.setAlerts(m.shopId, m.userId, alerts, clock.now());
      }),

    /** Quiet until the chosen day comes. Only a coffee that nobody should drink comes all the same. */
    setVacation: (userId: string, until: PlainDate | null): Promise<void> =>
      unit.run(SYSTEM, (tx) => tx.teamPhones.setVacation(userId, until, clock.now())),
  };
}

/** It says every half minute that it is still there. A browser may only make a sound after somebody has clicked on the page. */
export const makeBrowserPages = ({ unit, clock }: Deps) => ({
  here: (sessionId: string, shopId: string, canRing: boolean): Promise<void> =>
    unit.run(SYSTEM, (tx) => tx.teamPhones.browserIs(sessionId, shopId, canRing, clock.now())),
});
