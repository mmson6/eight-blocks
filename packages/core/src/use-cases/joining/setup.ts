import type { FoodPaper, FoodPaperKind } from "../../directory/license";
import { licenseOf } from "../../directory/license";
import {
  DETAILS_ANSWER_DAYS,
  type DetailsAsked,
  detailsStep,
  mayTakeOrders,
  missingToOpen,
  type NotReady,
} from "../../directory/opening";
import type { HeldBecause } from "../../directory/shop-now";
import type { PayoutGateway } from "../../ports/payout-gateway";
import type { UnitOfWork } from "../../ports/unit-of-work";
import { assignmentOn, feesFrom, isDearer, newestOf, planOn, rateIn } from "../../pricing/commission";
import { lastDayOf, type Offer, planToOffer } from "../../pricing/offer";
import { DEFAULT_FEE_PLAN_CODE, type FeePlan } from "../../pricing/types";
import type { Clock } from "../../shared/clock";
import { atLocal, localTime } from "../../shared/local-time";
import { addDays, daysBetween, type PlainDate, weekday } from "../../shared/plain-date";
import { NotFound, Refused } from "../../shared/refused";
import { SYSTEM } from "../../shared/who";
import { oneByOne } from "../one-by-one";
import type { Member } from "../orders/shop";
import { asPerson, throwAway } from "../shop/coffees";
import { isTaxKnown } from "../shop/moved";
import type { Tx } from "../tx";
import { weLook } from "./claims";

// From a page to a shop that takes orders, and staying one (Web 6.5 to 6.9, 6.21, 9.9). What is missing is worked out by
// `missingToOpen`, whether an open shop may go on by `mayTakeOrders`. docs/OWNERS.md, part 3.

export interface SetupRecord {
  readonly id: string;
  readonly slug: string;
  readonly name: string;
  readonly status: "page_only" | "onboarding" | "active" | "paused" | "offboarded";
  readonly timeZone: string;
  readonly heldBecause: HeldBecause | null;
  readonly market: {
    readonly id: string;
    readonly country: string;
    readonly taxFiledBy: "roastery" | "eightblocks";
    readonly partnerPlaces: number;
    readonly partnerMonths: number;
    readonly bankDays: number;
  };
  readonly legalName: string | null;
  readonly legalAddress: string | null;
  readonly taxAccount: string | null;
  readonly phone: string | null;
  readonly town: string | null;
  readonly region: string;
  /** Newest first. `waiting`: nobody of us has looked yet. */
  readonly papers: readonly (FoodPaper & { readonly waiting: boolean })[];
  /** What the present owner signed. After a hand-over the new one signs again. */
  readonly agreement: {
    readonly version: string;
    readonly signedAt: Date;
    readonly planCode: string;
    readonly months: number | null;
  } | null;
  /** What it pays today. Null: it has never been open. */
  readonly plan: string | null;
  /** The newest version there is, and the first day on which it counts. */
  readonly newest: { readonly version: string; readonly startsOn: PlainDate } | null;
  readonly coffeesOnSale: number;
  readonly pickup: boolean;
  readonly ships: boolean;
  readonly opening: {
    readonly opensAt: Date;
    readonly answer: "yes" | "change" | null;
  } | null;
  readonly bank: { readonly accountId: string | null; readonly canBePaid: boolean };
  /** Tests and cancelled orders are none. */
  readonly firstOrderAt: Date | null;
  readonly detailsAsked: (DetailsAsked & { readonly year: number }) | null;
}

export interface Setups {
  /** Locks the shop. */
  get(shopId: string): Promise<SetupRecord>;
  saveBusiness(
    shopId: string,
    set: { readonly legalName?: string; readonly legalAddress?: string; readonly taxAccount?: string | null },
  ): Promise<void>;
  addPaper(
    shopId: string,
    p: {
      readonly kind: FoodPaperKind | "organic";
      readonly number: string;
      readonly fileKey: string;
      readonly validUntil: PlainDate | null;
      readonly at: Date;
    },
  ): Promise<void>;
  partnersSoFar(marketId: string): Promise<number>;
  sign(
    shopId: string,
    s: {
      readonly version: string;
      readonly by: string;
      readonly name: string;
      readonly title: string;
      readonly offer: Offer;
      readonly at: Date;
    },
  ): Promise<void>;
  /** The owner wants to sell: from "page only" to "getting ready". */
  begin(shopId: string): Promise<void>;
  setBankAccount(shopId: string, accountId: string): Promise<void>;
  ownerEmail(shopId: string): Promise<string>;
  askToOpen(
    shopId: string,
    o: { readonly by: string; readonly opensAt: Date; readonly at: Date },
  ): Promise<void>;
  /** Shops whose day has come and that we said yes to. */
  toOpen(at: Date): Promise<string[]>;
  sendBack(shopId: string, why: string, at: Date): Promise<void>;
  /** One of us looked at the shop once (Web 10.8). */
  answerOpening(
    shopId: string,
    o: {
      readonly yes: boolean;
      readonly whatToChange: string | null;
      readonly by: string;
      readonly at: Date;
    },
  ): Promise<boolean>;
  /** One of us compared the paper. Returns whose it was. Null: somebody was faster. */
  decidePaper(
    id: string,
    o: {
      readonly yes: boolean;
      readonly kind: FoodPaperKind | "organic" | null;
      readonly validUntil: PlainDate | null;
      readonly note: string | null;
      readonly at: Date;
    },
  ): Promise<string | null>;
  open(
    shopId: string,
    o: { readonly offer: Offer; readonly from: Date; readonly until: Date | null },
  ): Promise<void>;
  /** Every shop that sells, for the question of the night. */
  selling(): Promise<string[]>;
  hold(shopId: string, because: HeldBecause | null): Promise<void>;
  askDetails(shopId: string, year: number, at: Date): Promise<boolean>;
  askDetailsAgain(shopId: string, year: number, at: Date): Promise<void>;
  /** Null: nothing is open. */
  answerDetails(shopId: string, by: string, changed: readonly string[], at: Date): Promise<number | null>;
  /** What the shop has earned and no bank has got (Web 5.77, 6.8). */
  waitingMoney(shopId: string): Promise<number>;
}

interface SetupDeps {
  readonly unit: UnitOfWork<Tx>;
  readonly clock: Clock;
}

/** Everything between this shop and its first order, on the day it wants to open. */
export async function whatIsMissing(tx: Tx, s: SetupRecord, on: PlainDate): Promise<NotReady[]> {
  const license = licenseOf(s.papers);
  return missingToOpen(
    {
      licenseApproved: license.approved,
      licenseValidUntil: license.validUntil,
      shopFilesTax: s.market.taxFiledBy === "roastery",
      taxAccountGiven: s.taxAccount !== null,
      taxRateKnown: s.town !== null && (await isTaxKnown(tx, { region: s.region, town: s.town }, on)),
      phoneGiven: s.phone !== null,
      agreementSigned: s.agreement !== null,
      coffeesOnSale: s.coffeesOnSale,
      pickupOffered: s.pickup,
      shippingOffered: s.ships,
      weSaidYes: s.opening?.answer === "yes",
    },
    on,
  );
}

export const makeSaveBusiness =
  ({ unit }: Pick<SetupDeps, "unit">) =>
  (
    m: Member,
    set: { readonly legalName?: string; readonly legalAddress?: string; readonly taxAccount?: string | null },
  ): Promise<void> =>
    unit.run(asPerson(m), (tx) => tx.setups.saveBusiness(m.shopId, set));

/** A new paper waits for our look. The old one counts until then (Web 6.6, 10.8). */
export const makeSendLicense =
  ({ unit, clock }: SetupDeps) =>
  (
    m: Member,
    p: {
      readonly kind: FoodPaperKind | "organic";
      readonly number: string;
      readonly uploadId: string;
      readonly validUntil: PlainDate | null;
    },
  ): Promise<void> =>
    unit.run(asPerson(m), async (tx) => {
      const at = clock.now();
      if (p.kind === "renewal_receipt" && p.validUntil === null) {
        throw new Refused("invalid_request", { why: "which_license" });
      }
      const [fileKey] = await tx.uploads.use([p.uploadId], "license", at);
      if (!fileKey) throw new Refused("invalid_request", { why: "file" });
      await tx.setups.addPaper(m.shopId, { ...p, fileKey, at });
      await tx.outbox.add(weLook("license", m.shopId));
    });

/** Its orders are open, or on a break. */
const sells = (s: SetupRecord): boolean => s.status === "active" || s.status === "paused";

/**
 * What this shop signs. Whoever has signed and not opened yet keeps what stood on the page. Whoever sells already reads what counts today and for how
 * long, with the newest rates under the same name, because those are what a new signature is about. So does a new owner.
 */
export async function offerFor(
  tx: Tx,
  s: SetupRecord,
  at: Date,
): Promise<Offer & { /** The last day, if it runs already. */ readonly until: PlainDate | null }> {
  const plans = await plansFor(tx, s);
  const newest = (code: string): string =>
    newestOf(plans, plans.find((p) => p.code === code)?.family ?? code).code;
  if (s.agreement && !sells(s)) {
    const { planCode, months } = s.agreement;
    return { planCode, months, until: null };
  }
  const data = s.plan && (await tx.shopping.plans([s.id])).get(s.id);
  if (data) {
    const ends = assignmentOn(data, at)?.endsAt ?? null;
    const until = ends && addDays(localTime(ends, s.timeZone).day, -1);
    return { planCode: newest(planOn(data, at).code), months: null, until };
  }
  const offer = planToOffer(await tx.setups.partnersSoFar(s.market.id), s.market);
  return { ...offer, planCode: newest(offer.planCode), until: null };
}

const plansFor = async (tx: Tx, s: SetupRecord): Promise<readonly FeePlan[]> =>
  (await tx.shopping.plans([s.id])).get(s.id)?.plans ?? [];

/** The fees as a shop reads them before it signs: its own customers, a first order we bring, and every one after. */
export async function feesToSign(
  tx: Tx,
  s: SetupRecord,
  at: Date,
): Promise<{
  readonly offer: Awaited<ReturnType<typeof offerFor>>;
  readonly rates: { readonly own: number; readonly first: number; readonly repeat: number };
  /** What a first order costs when the time as a partner is over. */
  readonly laterFirst: number | null;
}> {
  const offer = await offerFor(tx, s, at);
  const plans = await plansFor(tx, s);
  const plan = plans.find((p) => p.code === offer.planCode);
  if (!plan) throw new NotFound("fee plan");
  const later = newestOf(plans, DEFAULT_FEE_PLAN_CODE);
  return {
    offer,
    rates: {
      own: rateIn(plan, "roastery", "first"),
      first: rateIn(plan, "platform", "first"),
      repeat: rateIn(plan, "platform", "repeat"),
    },
    laterFirst: offer.months === null && offer.until === null ? null : rateIn(later, "platform", "first"),
  };
}

export interface SignedWith {
  readonly version: string;
  readonly planCode: string;
  readonly name: string;
  readonly title: string;
}

/**
 * A shop that sells goes on with the signature, also after somebody else has bought it. So who sells, and who sends the sales tax to the state, has to
 * be there before. A shop that has not opened yet is asked for the account on its way (`missingToOpen`).
 */
export const missingToSign = (s: SetupRecord): readonly ("legal_name" | "tax_account")[] =>
  !sells(s)
    ? []
    : [
        ...(s.legalName ? [] : ["legal_name" as const]),
        ...(s.market.taxFiledBy === "roastery" && !s.taxAccount ? ["tax_account" as const] : []),
      ];

/** The owner types their name under the version and the fees that stood on the page. */
export async function signIn(tx: Tx, m: Member, o: SignedWith, at: Date): Promise<void> {
  const s = await tx.setups.get(m.shopId);
  if (!s.newest) throw new NotFound("agreement");
  const missing = missingToSign(s);
  if (missing.length > 0) throw new Refused("too_late", { why: "missing", missing });
  const offer = await offerFor(tx, s, at);
  if (o.version !== s.newest.version || o.planCode !== offer.planCode) {
    // Somebody else was the tenth partner a minute ago, or a new version came. They read it again.
    throw new Refused("changed_meanwhile");
  }
  // Pressed twice: the first one counts.
  if (s.agreement?.version !== o.version)
    await tx.setups.sign(m.shopId, {
      version: o.version,
      by: m.userId,
      name: o.name.trim(),
      title: o.title.trim(),
      offer,
      at,
    });
  if (s.status === "page_only") await tx.setups.begin(m.shopId);
  if (s.heldBecause === "agreement_missing") await tx.setups.hold(m.shopId, null);
}

/** "Sign" (Web 6.7). */
export const makeSignAgreement =
  ({ unit, clock }: SetupDeps) =>
  (m: Member, o: SignedWith): Promise<void> =>
    unit.run(asPerson(m), (tx) => signIn(tx, m, o, clock.now()));

/** Opens their account once, and gives the browser the secret for their form (Web 6.8). */
export const makeOpenBankForm =
  ({ unit, payouts }: Pick<SetupDeps, "unit"> & { readonly payouts: PayoutGateway }) =>
  async (m: Member): Promise<{ readonly secret: string }> => {
    const { shop, email } = await unit.run(asPerson(m), async (tx) => {
      if (await tx.claims.isOpenFor(m.shopId)) throw new Refused("too_late", { why: "somebody_else" });
      return { shop: await tx.setups.get(m.shopId), email: await tx.setups.ownerEmail(m.shopId) };
    });
    let { accountId } = shop.bank;
    if (!accountId) {
      // Whoever buys the roastery gets an account of their own, also in the week in which the one before opened theirs.
      const opened = await payouts.open({
        key: `${shop.id}:${m.userId}`,
        shopId: shop.id,
        name: shop.legalName ?? shop.name,
        email,
        country: shop.market.country,
      });
      accountId = opened.accountId;
      await unit.run(asPerson(m), (tx) => tx.setups.setBankAccount(m.shopId, opened.accountId));
    }
    return payouts.form(accountId);
  };

/** Shops open at eight. */
export const OPENS_AT = 8 * 60;
/** We need a working day to look, so the first day somebody can choose is the day after tomorrow. */
const FIRST_DAY_AHEAD = 2;
const LAST_DAY_AHEAD = 90;

/** The days to choose from: not a Sunday, because our look and the first questions need people. */
export function openingDays(today: PlainDate): PlainDate[] {
  return Array.from({ length: 28 }, (_, n) => addDays(today, FIRST_DAY_AHEAD + n)).filter(
    (d) => weekday(d) !== 0,
  );
}

/** Our look may still be missing, everything of theirs has to be there. */
export async function askToOpenIn(
  tx: Tx,
  m: Member,
  on: PlainDate,
  at: Date,
): Promise<{ readonly opensAt: Date }> {
  const s = await tx.setups.get(m.shopId);
  if (s.status === "active" || s.status === "paused") throw new Refused("too_late", { why: "open" });
  const today = localTime(at, s.timeZone).day;
  if (on < addDays(today, 1) || on > addDays(today, LAST_DAY_AHEAD)) {
    throw new Refused("invalid_request", { why: "day" });
  }
  const theirs = theirsToDo(s, await whatIsMissing(tx, s, on));
  if (theirs.length > 0) throw new Refused("too_late", { why: "missing", missing: theirs });
  const opensAt = atLocal(on, OPENS_AT, s.timeZone);
  await tx.setups.askToOpen(m.shopId, { by: m.userId, opensAt, at });
  await tx.outbox.add(weLook("opening", m.shopId));
  return { opensAt };
}

/** Without what is ours: the license may be with us, and the tax rate of the town is our task. */
export const theirsToDo = (s: SetupRecord, missing: readonly NotReady[]): NotReady[] =>
  missing.filter(
    (x) => x !== "our_look" && x !== "tax_rate" && !(x === "license" && s.papers.some((p) => p.waiting)),
  );

/** "Send it to us and open" (Web 6.9). */
export const makeAskToOpen =
  ({ unit, clock }: SetupDeps) =>
  (m: Member, on: PlainDate): Promise<{ readonly opensAt: Date }> =>
    unit.run(asPerson(m), async (tx) => {
      const at = clock.now();
      // We typed it in, and they went through the seven steps instead of the one page. The page is public with this press.
      const typed = await tx.prepared.get(m.shopId);
      if (typed && !typed.finishedAt) {
        await throwAway(tx, await tx.prepared.publish(m.shopId, { sells: true, at }));
      }
      return askToOpenIn(tx, m, on, at);
    });

/** "Yes, open on Apr 19", or what has to change first (Web 10.8). */
export const makeAnswerOpening =
  ({ unit, clock }: SetupDeps) =>
  (
    us: { readonly email: string },
    shopId: string,
    o: { readonly yes: boolean; readonly whatToChange: string | null },
  ): Promise<void> =>
    unit.run(SYSTEM, async (tx) => {
      if (!o.yes && !o.whatToChange?.trim()) throw new Refused("invalid_request", { why: "what_to_change" });
      const at = clock.now();
      if (o.yes) {
        // On the day itself nobody of us is there to look, so nothing may be missing when we say yes.
        const s = await tx.setups.get(shopId);
        const on = localTime(s.opening?.opensAt ?? at, s.timeZone).day;
        const missing = (await whatIsMissing(tx, s, on)).filter((m) => m !== "our_look");
        if (missing.length > 0) throw new Refused("too_late", { why: "missing", missing });
      }
      if (!(await tx.setups.answerOpening(shopId, { ...o, by: us.email, at }))) throw new Refused("too_late");
      await tx.outbox.add({
        kind: "email",
        email: o.yes ? "opening_is_set" : "not_open_yet",
        about: { roasteryId: shopId },
      });
      await tx.ourLog.write({
        by: us.email,
        what: o.yes ? "opening_yes" : "opening_no",
        about: { kind: "roastery", id: (await tx.setups.get(shopId)).slug },
        because: o.whatToChange,
        at,
      });
    });

/**
 * The paper is right, or it is not (Web 10.8). We write down until when it holds, and what kind it is, because a shop
 * can mistake one for the other. A shop that waited for it opens again in the same minute.
 */
export const makeDecidePaper =
  ({ unit, clock }: SetupDeps) =>
  (
    us: { readonly email: string },
    id: string,
    o: {
      readonly yes: boolean;
      readonly kind: FoodPaperKind | "organic" | null;
      readonly validUntil: PlainDate | null;
      readonly note: string | null;
    },
  ): Promise<void> =>
    unit.run(SYSTEM, async (tx) => {
      const at = clock.now();
      if (!o.yes && !o.note?.trim()) throw new Refused("invalid_request", { why: "note" });
      const shopId = await tx.setups.decidePaper(id, { ...o, at });
      if (!shopId) throw new Refused("too_late");
      const s = await tx.setups.get(shopId);
      await tx.ourLog.write({
        by: us.email,
        what: o.yes ? "license_yes" : "license_no",
        about: { kind: "roastery", id: s.slug },
        after: { kind: o.kind, validUntil: o.validUntil },
        because: o.note,
        at,
      });
      if (!o.yes) {
        await tx.outbox.add({ kind: "email", email: "license_refused", about: { paperId: id } });
        return;
      }
      await tx.outbox.add({
        kind: "email",
        email: "license_is_fine",
        about: { roasteryId: shopId, paperId: id },
      });
      const { approved, validUntil } = licenseOf(s.papers);
      const today = localTime(at, s.timeZone).day;
      if (s.heldBecause === "license_ran_out" && approved && (validUntil === null || validUntil >= today)) {
        await tx.setups.hold(shopId, null);
      }
    });

/** Every ten minutes: shops whose day has come. One transaction writes the signed plan and opens the shop. */
export const makeOpenShops =
  ({ unit, clock }: SetupDeps) =>
  async (): Promise<number> => {
    const at = clock.now();
    const due = await unit.run(SYSTEM, (tx) => tx.setups.toOpen(at));
    return oneByOne(due, (id) =>
      unit.run(SYSTEM, async (tx) => {
        const s = await tx.setups.get(id);
        const on = localTime(at, s.timeZone).day;
        const missing = await whatIsMissing(tx, s, on);
        if (missing.length > 0) {
          await tx.setups.sendBack(id, missing.join(","), at);
          await tx.outbox.add({ kind: "email", email: "not_open_yet", about: { roasteryId: id } });
          return 0;
        }
        const offer = await offerFor(tx, s, at);
        const last = lastDayOf(offer, on);
        await tx.setups.open(id, {
          offer,
          from: at,
          until: last && atLocal(addDays(last, 1), 0, s.timeZone),
        });
        await tx.outbox.add({ kind: "email", email: "shop_is_open", about: { roasteryId: id } });
        await tx.outbox.add({ kind: "email", email: "tell_who_asked", about: { roasteryId: id } });
        return 1;
      }),
    );
  };

/** Days before the end of a license on which we write (Web 5.26). */
const LICENSE_WARNINGS = [30, 7] as const;

/** What stops new orders of this shop today. null: nothing. */
export function holdsNow(s: SetupRecord, today: PlainDate): Exclude<HeldBecause, "us"> | null {
  const license = licenseOf(s.papers);
  const answer = mayTakeOrders(
    {
      licenseApproved: license.approved,
      licenseValidUntil: license.validUntil,
      bankConnected: s.bank.canBePaid,
      daysSinceFirstOrder: s.firstOrderAt && daysBetween(localTime(s.firstOrderAt, s.timeZone).day, today),
      detailsAsked: s.detailsAsked,
      newAgreementFrom: s.newest && s.agreement?.version !== s.newest.version ? s.newest.startsOn : null,
    },
    today,
    s.market.bankDays,
  );
  return answer === "yes" ? null : answer;
}

/** What would stop new orders of a shop, or cost it more, and the day on which it does (roasters, rule 55). */
export interface Soon {
  readonly what: "license" | "agreement" | "details" | "bank" | "fee" | "goal";
  readonly on: PlainDate;
  /** We have the new paper, and look at it. */
  readonly weLook?: true;
}
const SOON_DAYS = 30;

/** A line on Today before it happens, and not only a letter a month before. */
export const makeWhatIsSoon =
  ({ unit, clock }: SetupDeps) =>
  (m: Member): Promise<readonly Soon[]> =>
    unit.look(asPerson(m), async (tx) => {
      const now = clock.now();
      const s = await tx.setups.get(m.shopId);
      if (s.status !== "active" && s.status !== "paused") return [];
      const today = localTime(now, s.timeZone).day;
      const last = addDays(today, SOON_DAYS);
      const soon: Soon[] = [];
      const add = (what: Soon["what"], on: PlainDate | null, more: Pick<Soon, "weLook"> = {}) => {
        if (on !== null && on > today && on <= last) soon.push({ what, on, ...more });
      };
      const { validUntil } = licenseOf(s.papers);
      add(
        "license",
        validUntil && addDays(validUntil, 1),
        s.papers.some((p) => p.waiting) ? { weLook: true } : {},
      );
      if (s.newest && s.agreement?.version !== s.newest.version) add("agreement", s.newest.startsOn);
      if (s.detailsAsked) {
        const { on, againOn } = s.detailsAsked;
        add("details", addDays(againOn ?? addDays(on, DETAILS_ANSWER_DAYS), DETAILS_ANSWER_DAYS + 1));
      }
      if (!s.bank.canBePaid && s.firstOrderAt)
        add("bank", addDays(localTime(s.firstOrderAt, s.timeZone).day, s.market.bankDays + 1));
      const pricing = (await tx.shopping.plans([m.shopId])).get(m.shopId);
      const fees = pricing && feesFrom(pricing, now);
      if (fees?.next && isDearer(fees.now, fees.next.plan))
        add("fee", localTime(fees.next.from, s.timeZone).day);
      const standing = await tx.standings.saved(m.shopId);
      // Under one of the four goals since that day. A shop with few orders is under none.
      if (standing && standing.standing !== "good" && standing.standing !== "too_new")
        soon.push({ what: "goal", on: standing.since });
      return soon.sort((a, b) => (a.on < b.on ? -1 : 1));
    });

/** Every night, for every shop that sells: may it go on? (`mayTakeOrders`) */
export const makeAskWhoMaySell =
  ({ unit, clock }: SetupDeps) =>
  async (): Promise<number> => {
    const shops = await unit.run(SYSTEM, (tx) => tx.setups.selling());
    return oneByOne(shops, (id) =>
      unit.run(SYSTEM, async (tx) => {
        const at = clock.now();
        const s = await tx.setups.get(id);
        const today = localTime(at, s.timeZone).day;
        await warnBefore(tx, s, today);
        // What we stopped ourselves stays stopped until one of us lets it go.
        if (s.heldBecause === "us") return 0;
        const because = holdsNow(s, today);
        if (because === s.heldBecause) return 0;
        await tx.setups.hold(id, because);
        if (because) {
          await tx.outbox.add({ kind: "email", email: "orders_held", about: { roasteryId: id, because } });
        }
        return 1;
      }),
    );
  };

async function warnBefore(tx: Tx, s: SetupRecord, today: PlainDate): Promise<void> {
  const about = { roasteryId: s.id };
  const { validUntil } = licenseOf(s.papers);
  if (validUntil && validUntil >= today) {
    const left = daysBetween(today, validUntil);
    // The nearest of the two that has come. A night without the job is made up for the next one.
    const due = LICENSE_WARNINGS.filter((n) => left <= n).at(-1);
    if (due && (await tx.once(`license_ends:${s.id}:${validUntil}:${due}`))) {
      await tx.outbox.add({ kind: "email", email: "license_ends", about: { ...about, on: validUntil } });
    }
  }
  if (s.detailsAsked && detailsStep(s.detailsAsked, today) === "ask_again") {
    await tx.setups.askDetailsAgain(s.id, s.detailsAsked.year, atLocal(today, 12 * 60, s.timeZone));
    await tx.outbox.add({
      kind: "email",
      email: "still_right",
      about: { ...about, year: String(s.detailsAsked.year), round: "2" },
    });
  }
  // Money waits and there is no bank: on the first Friday, and once more a week later (Web 5.77).
  if (!s.bank.canBePaid && weekday(today) === 5 && (await tx.setups.waitingMoney(s.id)) > 0) {
    const round = (await tx.once(`money_waits:${s.id}:1`))
      ? "1"
      : (await tx.once(`money_waits:${s.id}:2`))
        ? "2"
        : null;
    if (round) await tx.outbox.add({ kind: "email", email: "money_waits", about: { ...about, round } });
  }
}

/** The first Monday of January: "Is this still right?" (Web 9.9, 5.80). */
export const makeAskDetails =
  ({ unit, clock }: SetupDeps) =>
  async (): Promise<number> => {
    const at = clock.now();
    const shops = await unit.run(SYSTEM, (tx) => tx.setups.selling());
    return oneByOne(shops, (id) =>
      unit.run(SYSTEM, async (tx) => {
        const s = await tx.setups.get(id);
        const { day, minutes } = localTime(at, s.timeZone);
        const month = day.slice(5, 7);
        const date = Number(day.slice(8, 10));
        // From the first Monday on, so a night without the job does not lose a year.
        const mondayHasBeen = date - ((weekday(day) + 6) % 7) >= 1;
        if (month !== "01" || !mondayHasBeen || minutes < OPENS_AT) return 0;
        const year = Number(day.slice(0, 4));
        if (!(await tx.setups.askDetails(id, year, at))) return 0;
        await tx.outbox.add({
          kind: "email",
          email: "still_right",
          about: { roasteryId: id, year: String(year), round: "1" },
        });
        return 1;
      }),
    );
  };

/** "Yes, all of it is right." With their name on it. */
export const makeAnswerDetails =
  ({ unit, clock }: SetupDeps) =>
  (m: Member, changed: readonly string[] = []): Promise<void> =>
    unit.run(asPerson(m), async (tx) => {
      const year = await tx.setups.answerDetails(m.shopId, m.userId, changed, clock.now());
      if (year === null) throw new Refused("too_late");
      const s = await tx.setups.get(m.shopId);
      if (s.heldBecause === "details_unconfirmed") await tx.setups.hold(m.shopId, null);
    });
