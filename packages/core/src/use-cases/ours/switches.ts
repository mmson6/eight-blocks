import type { UnitOfWork } from "../../ports/unit-of-work";
import type { Clock } from "../../shared/clock";
import { Refused } from "../../shared/refused";
import { isOlder } from "../../shared/version";
import { SYSTEM } from "../../shared/who";
import type { SwitchKey, Tx } from "../tx";
import type { Us } from "./log";

// What one of us turns off on a bad day (Web 10.22). Each one counts at once, because every page and every job asks for it.

export const OUR_SWITCHES = [
  "take_orders",
  "take_payments",
  "send_payouts",
  "send_messages",
  "first_order_discount",
] as const satisfies readonly SwitchKey[];
export type OurSwitch = (typeof OUR_SWITCHES)[number];

/** It has to fit on one line of a phone, or on two. */
const LONGEST_MESSAGE = 160;
const VERSION = /^\d{1,3}(\.\d{1,3}){0,2}$/;

export function makeOurSwitches({ unit, clock }: { readonly unit: UnitOfWork<Tx>; readonly clock: Clock }) {
  const write = (
    tx: Tx,
    us: Us,
    key: SwitchKey,
    after: Readonly<Record<string, unknown>>,
    because: string | null = null,
  ) =>
    tx.ourLog.write({
      by: us.email,
      what: "switch",
      about: { kind: "switch", id: key },
      after,
      because,
      at: clock.now(),
    });

  return {
    /** Off needs a reason, for whoever finds it off tomorrow. */
    flip: (
      us: Us,
      key: OurSwitch,
      o: { readonly on: boolean; readonly because: string | null },
    ): Promise<void> =>
      unit.run(SYSTEM, async (tx) => {
        const because = o.because?.trim() || null;
        if (!o.on && because === null) throw new Refused("invalid_request", { field: "because" });
        if ((await tx.switches.isOn(key)) === o.on) return;
        // The books stopped them. They go on when somebody has found out why (Web 10.15).
        if (key === "send_payouts" && o.on && (await tx.closing.openDays()).length > 0) {
          throw new Refused("changed_meanwhile", { why: "books" });
        }
        await tx.switches.set(key, { on: o.on, by: us.email, at: clock.now() });
        await write(tx, us, key, { on: o.on }, because);
      }),

    /** One line at the top of every page. null: it goes. */
    say: (us: Us, words: string | null): Promise<void> =>
      unit.run(SYSTEM, async (tx) => {
        const value = words?.trim().replace(/\s+/g, " ") || null;
        if (value && value.length > LONGEST_MESSAGE) throw new Refused("invalid_request", { field: "words" });
        await tx.switches.set("banner", { on: value !== null, value, by: us.email, at: clock.now() });
        await write(tx, us, "banner", { on: value !== null, ...(value ? { words: value } : {}) });
      }),

    /** An app that is too old may not know our prices and terms as they are now. */
    mayOrder: (appVersion: string): Promise<boolean> =>
      unit.look(SYSTEM, async (tx) => {
        const oldest = await tx.switches.value("min_app_version");
        return oldest === null || !isOlder(appVersion, oldest);
      }),

    /** Older apps are asked to update before they order. */
    oldestApp: (us: Us, version: string): Promise<void> =>
      unit.run(SYSTEM, async (tx) => {
        const value = version.trim();
        if (!VERSION.test(value)) throw new Refused("invalid_request", { field: "version" });
        await tx.switches.set("min_app_version", { on: true, value, by: us.email, at: clock.now() });
        await write(tx, us, "min_app_version", { on: true, version: value });
      }),
  };
}
