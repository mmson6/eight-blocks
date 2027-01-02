import type { UnitOfWork } from "../../ports/unit-of-work";
import type { Clock } from "../../shared/clock";
import { NotFound, Refused } from "../../shared/refused";
import { SYSTEM } from "../../shared/who";
import type { Tx } from "../tx";
import { changedOnly, type Us } from "./log";

// Our own people (Web 10.17, 10.18). Whoever stands on this list, and has shown a passkey, is let in.

export type StaffCan = "everything" | "answer_customers";
export interface StaffMember {
  readonly email: string;
  readonly name: string;
  readonly can: StaffCan;
  readonly passkeySince: Date | null;
}

export interface OurStaff {
  /** Locks it. null: not one of us (anymore). */
  get(email: string): Promise<StaffMember | null>;
  all(): Promise<StaffMember[]>;
  /** Somebody who was here before is one of us again. */
  add(o: {
    readonly email: string;
    readonly name: string;
    readonly can: StaffCan;
    readonly by: string;
    readonly at: Date;
  }): Promise<void>;
  change(email: string, o: { readonly name?: string; readonly can?: StaffCan }): Promise<void>;
  remove(email: string, at: Date): Promise<void>;
  /** From now on only this account opens our pages for them. */
  hasPasskey(email: string, userId: string, since: Date): Promise<void>;
  /** This account made the key of one of us, whatever its address is now. */
  madeAKey(userId: string): Promise<boolean>;
  /** Their device is lost. Every key of theirs goes, every session ends, and the next one they make counts. */
  forgetPasskeys(email: string): Promise<void>;
}

export interface OurStaffDeps {
  readonly unit: UnitOfWork<Tx>;
  readonly clock: Clock;
}

const EMAIL = /^\S+@\S+\.\S+$/;

export function makeOurStaff({ unit, clock }: OurStaffDeps) {
  /** Somebody has to be left who may do everything. Otherwise only the database could let anybody in again. */
  async function mustStay(tx: Tx, email: string): Promise<void> {
    const others = (await tx.ourStaff.all()).filter((p) => p.can === "everything" && p.email !== email);
    if (others.length === 0) throw new Refused("not_yours", { why: "the_last_one" });
  }
  const known = async (tx: Tx, email: string): Promise<StaffMember> => {
    const p = await tx.ourStaff.get(email);
    if (!p) throw new NotFound("staff");
    return p;
  };

  return {
    all: (): Promise<StaffMember[]> => unit.run(SYSTEM, (tx) => tx.ourStaff.all()),

    add: (
      us: Us,
      o: { readonly email: string; readonly name: string; readonly can: StaffCan },
    ): Promise<void> =>
      unit.run(SYSTEM, async (tx) => {
        const at = clock.now();
        const email = o.email.trim().toLowerCase();
        const name = o.name.trim();
        if (!EMAIL.test(email)) throw new Refused("invalid_request", { field: "email" });
        if (name.length === 0) throw new Refused("invalid_request", { field: "name" });
        if (await tx.ourStaff.get(email)) throw new Refused("changed_meanwhile", { why: "one_of_us" });
        await tx.ourStaff.add({ email, name, can: o.can, by: us.email, at });
        await tx.ourLog.write({
          by: us.email,
          what: "staff_added",
          about: { kind: "staff", id: email },
          after: { name, can: o.can },
          at,
        });
      }),

    change: (
      us: Us,
      email: string,
      o: { readonly name?: string | undefined; readonly can?: StaffCan | undefined },
    ): Promise<void> =>
      unit.run(SYSTEM, async (tx) => {
        const was = await known(tx, email);
        const name = o.name?.trim() || was.name;
        const can = o.can ?? was.can;
        const changed = changedOnly({ name: was.name, can: was.can as string }, { name, can });
        if (!changed) return;
        if (was.can === "everything" && can !== "everything") await mustStay(tx, email);
        await tx.ourStaff.change(email, { name, can });
        await tx.ourLog.write({
          by: us.email,
          what: "staff_changed",
          about: { kind: "staff", id: email },
          ...changed,
          at: clock.now(),
        });
      }),

    remove: (us: Us, email: string): Promise<void> =>
      unit.run(SYSTEM, async (tx) => {
        const at = clock.now();
        const was = await known(tx, email);
        await mustStay(tx, email);
        await tx.ourStaff.remove(email, at);
        await tx.ourLog.write({
          by: us.email,
          what: "staff_removed",
          about: { kind: "staff", id: email },
          before: { name: was.name, can: was.can },
          at,
        });
      }),

    /** "My phone is gone." Only another one of us can do this. */
    forgetPasskeys: (us: Us, email: string): Promise<void> =>
      unit.run(SYSTEM, async (tx) => {
        if (us.email === email) throw new Refused("not_yours", { why: "yourself" });
        await known(tx, email);
        await tx.ourStaff.forgetPasskeys(email);
        await tx.ourLog.write({
          by: us.email,
          what: "passkey",
          about: { kind: "staff", id: email },
          after: { forgotten: true },
          at: clock.now(),
        });
      }),

    /**
     * One of us, who has a key already, proves it before a key comes or goes. Everybody else may do as they like. Whoever only reads the
     * mailbox of one of us could also change the address of that account first, so the account is asked as well.
     */
    mayChangePasskeys: (o: {
      readonly userId: string;
      readonly email: string;
      readonly isProven: boolean;
    }): Promise<boolean> =>
      unit.run(SYSTEM, async (tx) => {
        if (o.isProven) return true;
        const p = await tx.ourStaff.get(o.email.toLowerCase());
        return !p?.passkeySince && !(await tx.ourStaff.madeAKey(o.userId));
      }),

    passkeyAdded: (userId: string, email: string): Promise<void> =>
      unit.run(SYSTEM, async (tx) => {
        const at = clock.now();
        const p = await tx.ourStaff.get(email.toLowerCase());
        if (!p) return;
        if (p.passkeySince === null) await tx.ourStaff.hasPasskey(p.email, userId, at);
        await tx.ourLog.write({
          by: p.email,
          what: "passkey",
          about: { kind: "staff", id: p.email },
          after: { added: true },
          at,
        });
      }),
  };
}
