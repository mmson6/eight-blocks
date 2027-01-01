import type { FileStore } from "../../ports/files";
import type { UnitOfWork } from "../../ports/unit-of-work";
import { commissionFor, planOn, rateIn, versionOn } from "../../pricing/commission";
import { firstDayOf, isDearer, NOTICE_DAYS } from "../../pricing/fee-change";
import { firstOrderDiscount } from "../../pricing/first-order";
import { type Kept, keptOf } from "../../pricing/keep";
import type { Acquisition, FeePlan, OrderSeq } from "../../pricing/types";
import type { Clock } from "../../shared/clock";
import { atLocal, localTime } from "../../shared/local-time";
import { applyRate, type Cents, cents } from "../../shared/money";
import { addDays, type PlainDate } from "../../shared/plain-date";
import { NotFound, Refused } from "../../shared/refused";
import { OUR_TIME_ZONE } from "../../shared/us";
import { SYSTEM } from "../../shared/who";
import type { Tx } from "../tx";
import type { OurAct, Us } from "./log";

// What shops pay, and what they sign (Web 10.13). The rates of a plan that a shop has never change: another rate is a new
// version with a first day. A cheaper one counts at once. A dearer one begins 30 days after our letter, and so does a new
// agreement (docs/FLOWS.md, part 7).

/** Basis points of the price of the coffee. */
export interface Rates {
  /** A first order at this shop by somebody we brought. */
  readonly first: number;
  readonly repeat: number;
  /** An order by one of the shop's own customers. */
  readonly own: number;
}
export interface NamedPlan extends FeePlan {
  readonly name: string;
}
export interface ShopWithFees {
  readonly id: string;
  readonly timeZone: string;
  /** It is open, or takes a break. */
  readonly sells: boolean;
  /** Not open yet: the plan that it has signed. */
  readonly signed: string | null;
  /** It leaves, so what we change does not reach it anymore. */
  readonly leaves: boolean;
}
export interface AgreementVersion {
  readonly version: string;
  readonly startsOn: PlainDate;
}

export interface OurFees {
  /** Every version of every plan. */
  plans(): Promise<readonly NamedPlan[]>;
  /** A shop has it, or has signed it. */
  isUsed(family: string): Promise<boolean>;
  add(o: {
    readonly code: string;
    readonly family: string;
    readonly name: string;
    readonly rates: Rates;
    readonly startsAt: Date | null;
    readonly toldAt: Date | null;
    readonly by: string;
    readonly at: Date;
  }): Promise<{ readonly id: string }>;
  rename(family: string, name: string): Promise<void>;
  setRates(planId: string, rates: Rates): Promise<void>;
  /** `instead`: what a shop gets that has signed for this one. Without it, false: somebody has signed for it, so it stays. */
  remove(planId: string, instead: string | null): Promise<boolean>;
  /** Those that sell, and those that have signed and will. */
  shops(): Promise<readonly ShopWithFees[]>;
  agreements(): Promise<readonly AgreementVersion[]>;
  addAgreement(o: {
    readonly version: string;
    readonly startsOn: PlainDate;
    readonly fileKey: string;
    readonly changes: readonly string[];
    readonly toldAt: Date | null;
    readonly at: Date;
  }): Promise<void>;
  /** false: somebody has signed it. */
  removeAgreement(version: string): Promise<boolean>;
  /** Shops that have signed any version, for the letter. */
  signedShops(): Promise<readonly string[]>;
}

export interface OurFeesDeps {
  readonly unit: UnitOfWork<Tx>;
  readonly clock: Clock;
  readonly files: FileStore;
}

/** Half of the price would be a mistake in typing. */
const MOST = 5000;
/** The plans that a new shop reads on its agreement. They can change, and they never go. */
export const PLANS_WE_OFFER = ["standard", "partner"] as const;

const ratesOf = (p: FeePlan): Rates => ({
  first: rateIn(p, "platform", "first"),
  repeat: rateIn(p, "platform", "repeat"),
  own: rateIn(p, "roastery", "first"),
});
const same = (a: Rates, b: Rates): boolean => a.first === b.first && a.repeat === b.repeat && a.own === b.own;

function check(rates: Rates): void {
  for (const [field, bps] of Object.entries(rates)) {
    if (!Number.isInteger(bps) || bps < 0 || bps > MOST) throw new Refused("invalid_request", { field });
  }
}
const named = (text: string): string => {
  const name = text.trim();
  if (name.length < 2 || name.length > 60) throw new Refused("invalid_request", { field: "name" });
  return name;
};
/** "Early partner, summer" becomes "early_partner_summer". */
const familyFor = (name: string, taken: ReadonlySet<string>): string => {
  const wish =
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "_")
      .replace(/^_+|_+$/g, "")
      .slice(0, 40) || "plan";
  if (!taken.has(wish)) return wish;
  for (let n = 2; ; n++) if (!taken.has(`${wish}_${n}`)) return `${wish}_${n}`;
};

export interface TriedOrder extends Kept {
  readonly plan: { readonly family: string; readonly name: string };
  readonly rateBps: number;
  readonly discount: Cents;
  /** Of the commission, after the discount. */
  readonly ours: Cents;
}

export function makeOurFees({ unit, clock, files }: OurFeesDeps) {
  const write = (
    tx: Tx,
    us: Us,
    kind: "plan" | "agreement",
    id: string,
    what: OurAct,
    o: {
      readonly before?: Readonly<Record<string, unknown>>;
      readonly after?: Readonly<Record<string, unknown>>;
      readonly because?: string;
    } = {},
  ) => tx.ourLog.write({ by: us.email, what, about: { kind, id }, at: clock.now(), ...o });
  const today = (): PlainDate => localTime(clock.now(), OUR_TIME_ZONE).day;
  const known = async (tx: Tx, family: string) => {
    const plans = await tx.ourFees.plans();
    const mine = plans.filter((p) => p.family === family);
    if (mine.length === 0) throw new NotFound("fee plan");
    return { plans, mine };
  };

  /** Every shop for which something changes with this version hears it from us, in the same minute. */
  async function tell(tx: Tx, { family, code }: FeePlan, start: Date, email: "fee_changes" | "fees_stay") {
    let told = 0;
    for (const s of await tx.ourFees.shops()) {
      const on = localTime(start, s.timeZone).day;
      if (s.sells) {
        const data = (await tx.shopping.plans([s.id])).get(s.id);
        if (!data) continue;
        const [before, after] = [planOn(data, new Date(start.getTime() - 1000)), planOn(data, start)];
        if (after.family !== family || before.id === after.id) continue;
        // Whoever leaves keeps the rates of the day on which they said so.
        if (email === "fee_changes" && s.leaves && isDearer(before, after)) continue;
        await tx.outbox.add({ kind: "email", email, about: { roasteryId: s.id, on, version: code } });
      } else {
        if (s.signed !== family) continue;
        await tx.outbox.add({ kind: "email", email, about: { roasteryId: s.id, on, version: code, family } });
      }
      told += 1;
    }
    return told;
  }

  return {
    /** A plan with a name of its own. A shop gets it on its page (Web 10.8). */
    add: (
      us: Us,
      o: { readonly name: string; readonly rates: Rates },
    ): Promise<{ readonly family: string }> =>
      unit.run(SYSTEM, async (tx) => {
        const name = named(o.name);
        check(o.rates);
        const plans = await tx.ourFees.plans();
        if (plans.some((p) => p.name.toLowerCase() === name.toLowerCase())) {
          throw new Refused("changed_meanwhile", { why: "name" });
        }
        const family = familyFor(name, new Set(plans.map((p) => p.family)));
        await tx.ourFees.add({
          code: family,
          family,
          name,
          rates: o.rates,
          startsAt: null,
          toldAt: null,
          by: us.email,
          at: clock.now(),
        });
        await write(tx, us, "plan", family, "plan_added", { after: { name, ...o.rates } });
        return { family };
      }),

    /** Another name counts at once. Other rates are another version, once a shop has the plan. */
    change: (
      us: Us,
      family: string,
      o: { readonly name: string; readonly rates: Rates; readonly from: PlainDate | null },
    ): Promise<{ readonly from: PlainDate | null; readonly told: number }> =>
      unit.run(SYSTEM, async (tx) => {
        const now = clock.now();
        const name = named(o.name);
        check(o.rates);
        const { plans, mine } = await known(tx, family);
        const running = versionOn(plans, family, now);
        const before = ratesOf(running);
        const wasCalled = mine[0]?.name ?? family;
        if (name !== wasCalled) {
          if (plans.some((p) => p.family !== family && p.name.toLowerCase() === name.toLowerCase())) {
            throw new Refused("changed_meanwhile", { why: "name" });
          }
          await tx.ourFees.rename(family, name);
        }
        const log = (after: Readonly<Record<string, unknown>>) =>
          write(tx, us, "plan", family, "plan_changed", {
            before: { name: wasCalled, ...before },
            after: { name, ...o.rates, ...after },
          });
        if (same(before, o.rates)) {
          if (name !== wasCalled) await log({});
          return { from: null, told: 0 };
        }
        const isOffered = (PLANS_WE_OFFER as readonly string[]).includes(family);
        if (!isOffered && !(await tx.ourFees.isUsed(family))) {
          await tx.ourFees.setRates(running.id, o.rates);
          await log({});
          return { from: null, told: 0 };
        }
        if (mine.some((p) => p.startsAt !== null && p.startsAt > now)) {
          // Two letters about two rates, and nobody knows which one counts.
          throw new Refused("changed_meanwhile", { why: "one_is_coming" });
        }
        const next: FeePlan = {
          id: "next",
          // One that is taken back is gone. The next one must not have its name, or a letter about it would count as sent.
          code: `${family}-${crypto.randomUUID().slice(0, 8)}`,
          family,
          startsAt: now,
          rules: [
            { id: "1", acquisition: "platform", orderSeq: "first", rateBps: o.rates.first },
            { id: "2", acquisition: "platform", orderSeq: "repeat", rateBps: o.rates.repeat },
            { id: "3", acquisition: "roastery", orderSeq: "any", rateBps: o.rates.own },
          ],
        };
        const isDear = isDearer(running, next);
        const firstDay = firstDayOf(next, running, today());
        const from = isDear ? (o.from ?? firstDay) : today();
        if (from < firstDay) throw new Refused("invalid_request", { field: "from", why: "notice", firstDay });
        const startsAt = isDear ? atLocal(from, 0, OUR_TIME_ZONE) : now;
        await tx.ourFees.add({
          code: next.code,
          family,
          name,
          rates: o.rates,
          startsAt,
          // The letter counts from the day on which it leaves.
          toldAt: isDear ? atLocal(today(), 0, OUR_TIME_ZONE) : null,
          by: us.email,
          at: now,
        });
        const told = await tell(tx, next, startsAt, "fee_changes");
        await log({ from, told });
        return { from, told };
      }),

    /**
     * A higher fee that we have announced does not come after all. Everybody who heard of it hears that, too. Whoever has signed for it pays what
     * the others pay. If that is more in one of the rates, it stays: nothing gets dearer without a letter (docs/FLOWS.md, part 7).
     */
    takeBack: (us: Us, family: string, because: string): Promise<{ readonly told: number }> =>
      unit.run(SYSTEM, async (tx) => {
        const now = clock.now();
        if (because.trim().length < 3) throw new Refused("invalid_request", { field: "because" });
        const { mine } = await known(tx, family);
        const coming = mine.find((p) => p.startsAt !== null && p.startsAt > now);
        if (!coming?.startsAt) throw new Refused("changed_meanwhile");
        const told = await tell(tx, coming, coming.startsAt, "fees_stay");
        const running = versionOn(mine, family, now);
        if (!(await tx.ourFees.remove(coming.id, isDearer(coming, running) ? null : running.id)))
          throw new Refused("too_late", { why: "signed" });
        await write(tx, us, "plan", family, "plan_changed", {
          before: { ...ratesOf(coming) },
          after: { takenBack: true, told },
          because: because.trim(),
        });
        return { told };
      }),

    /** Nobody ever had it. */
    remove: (us: Us, family: string): Promise<void> =>
      unit.run(SYSTEM, async (tx) => {
        const { mine } = await known(tx, family);
        if ((PLANS_WE_OFFER as readonly string[]).includes(family) || (await tx.ourFees.isUsed(family))) {
          throw new Refused("too_late", { why: "used" });
        }
        for (const p of mine) await tx.ourFees.remove(p.id, null);
        await write(tx, us, "plan", family, "plan_changed", {
          before: { name: mine[0]?.name ?? family },
          after: { deleted: true },
        });
      }),

    /** One order as this shop would sell it on that day: what it gets, and what stays with us. */
    tryOrder: (o: {
      readonly shopSlug: string;
      readonly who: { readonly acquisition: Acquisition; readonly orderSeq: OrderSeq };
      readonly price: Cents;
      readonly on: PlainDate;
    }): Promise<TriedOrder> =>
      unit.look(SYSTEM, async (tx) => {
        const id = await tx.ourShops.idOf(o.shopSlug);
        const [shop] = id ? await tx.shopping.shops([id]) : [];
        const data = id && (await tx.shopping.plans([id])).get(id);
        if (!shop || !data) throw new NotFound("roastery");
        const at = new Date(atLocal(o.on, 12 * 60, shop.timeZone));
        const quote = commissionFor(data, { ...o.who, at });
        const kept = keptOf(o.price, quote.rateBps, await tx.shopping.cardRate(shop.market.id));
        const rule = (await tx.shopping.discountRules([shop.market.id], at)).get(shop.market.id) ?? null;
        const discount = firstOrderDiscount(rule, {
          coffee: o.price,
          fee: applyRate(o.price, quote.rateBps),
          ...o.who,
          hadItBefore: false,
        });
        const family = data.plans.find((p) => p.id === quote.planId)?.family ?? quote.planCode;
        const name = (await tx.ourFees.plans()).find((p) => p.family === family)?.name ?? family;
        return {
          ...kept,
          plan: { family, name },
          rateBps: quote.rateBps,
          discount,
          ours: cents(kept.commission - discount),
        };
      }),

    // ---- The agreement ------------------------------------------------------------------------------------------

    /** The full text, as a PDF. It counts when a version names it. */
    async sendText(bytes: Uint8Array, name: string): Promise<{ readonly key: string }> {
      const isPdf = [0x25, 0x50, 0x44, 0x46].every((b, i) => bytes[i] === b);
      if (!isPdf) throw new Refused("invalid_request", { field: "file" });
      const key = `agreements/${name}.pdf`;
      await files.put({ key, bytes, type: "application/pdf" });
      return { key };
    },

    /** The first one counts at once. Every later one says what is different, and begins 30 days after our letter. */
    async addAgreement(
      us: Us,
      o: { readonly startsOn: PlainDate; readonly changes: readonly string[]; readonly fileKey: string },
    ): Promise<{ readonly told: number }> {
      if (!/^agreements\/[\w-]+\.pdf$/.test(o.fileKey) || (await files.get(o.fileKey)) === null) {
        throw new Refused("invalid_request", { field: "file" });
      }
      const changes = o.changes.map((c) => c.trim()).filter((c) => c !== "");
      return unit.run(SYSTEM, async (tx) => {
        const now = clock.now();
        const all = await tx.ourFees.agreements();
        const isFirst = all.length === 0;
        if (all.some((a) => a.startsOn > today())) {
          throw new Refused("changed_meanwhile", { why: "one_is_coming" });
        }
        if (!isFirst) {
          const firstDay = addDays(today(), NOTICE_DAYS);
          if (o.startsOn < firstDay) {
            throw new Refused("invalid_request", { field: "startsOn", why: "notice", firstDay });
          }
          if (changes.length === 0) throw new Refused("invalid_request", { field: "changes" });
        }
        await tx.ourFees.addAgreement({
          version: o.startsOn,
          startsOn: o.startsOn,
          fileKey: o.fileKey,
          changes,
          toldAt: isFirst ? null : atLocal(today(), 0, OUR_TIME_ZONE),
          at: now,
        });
        const shops = isFirst ? [] : await tx.ourFees.signedShops();
        for (const roasteryId of shops) {
          await tx.outbox.add({
            kind: "email",
            email: "agreement_changes",
            about: { roasteryId, version: o.startsOn },
          });
        }
        await write(tx, us, "agreement", o.startsOn, "agreement_added", {
          after: { startsOn: o.startsOn, changes, told: shops.length },
        });
        return { told: shops.length };
      });
    },

    /** A mistake in the new text. Only before its first day, and before anybody signed it. */
    takeAgreementBack: (us: Us, version: string, because: string): Promise<void> =>
      unit.run(SYSTEM, async (tx) => {
        if (because.trim().length < 3) throw new Refused("invalid_request", { field: "because" });
        const it = (await tx.ourFees.agreements()).find((a) => a.version === version);
        if (!it || it.startsOn <= today()) throw new Refused("changed_meanwhile");
        if (!(await tx.ourFees.removeAgreement(version))) throw new Refused("too_late", { why: "signed" });
        for (const roasteryId of await tx.ourFees.signedShops()) {
          await tx.outbox.add({ kind: "email", email: "agreement_stays", about: { roasteryId, version } });
        }
        await write(tx, us, "agreement", version, "agreement_added", {
          after: { takenBack: true },
          because: because.trim(),
        });
      }),
  };
}
