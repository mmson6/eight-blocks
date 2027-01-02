import { type ClaimStep, nextClaimStep, type Proof } from "../../directory/claims";
import type { PhoneCaller } from "../../ports/phone-caller";
import type { Secrets } from "../../ports/secrets";
import type { UnitOfWork } from "../../ports/unit-of-work";
import type { WebPages } from "../../ports/web-pages";
import type { Clock } from "../../shared/clock";
import { CLAIM_CODE_MINUTES } from "../../shared/limits";
import { NotFound, Refused } from "../../shared/refused";
import { SYSTEM } from "../../shared/who";
import { payUntilNow } from "../money/payouts";
import { oneByOne } from "../one-by-one";
import type { Member } from "../orders/shop";
import type { PreparedRecord } from "../ours/prepared";
import { asPerson } from "../shop/coffees";
import type { Tx } from "../tx";

// From a public page to the shop of its owner (Web 6.3 to 6.18, 6.22 to 6.24). Who may have a page is decided by
// `nextClaimStep` alone. docs/OWNERS.md, part 2, explains every way.

/** Whoever claims is signed in, so their own address is confirmed before they start. */
export interface Claimant {
  readonly userId: string;
  readonly email: string;
}

export interface ClaimRecord {
  readonly id: string;
  readonly userId: string;
  readonly personName: string;
  readonly email: string;
  readonly listing: {
    readonly id: string;
    readonly slug: string;
    readonly name: string;
    readonly market: { readonly id: string; readonly slug: string; readonly timeZone: string };
    /** All of them are public. We never write or call anywhere else. */
    readonly contactEmail: string | null;
    readonly phone: string | null;
    readonly website: string | null;
    readonly instagram: string | null;
    readonly roasteryId: string | null;
  };
  readonly says: "owner" | "works_there";
  readonly status: "pending" | "waiting_owner" | "approved" | "rejected" | "expired";
  readonly method: Proof | null;
  readonly proofHeldAt: Date | null;
  readonly codeHash: string | null;
  readonly codeUntil: Date | null;
  readonly codeTries: number;
  readonly sends: number;
  readonly lastSentAt: Date | null;
  readonly word: string;
  readonly createdAt: Date;
  /** Somebody has the page already, and we asked them. */
  readonly asked: {
    readonly requestId: string;
    readonly at: Date;
    readonly answer: "staff" | "owner" | "unknown_person" | null;
  } | null;
  readonly rules: { readonly ownerAnswerDays: number };
}

export interface Claims {
  /** The open claim of this person for this page, or a new one. */
  start(o: {
    readonly who: Claimant;
    readonly name: string;
    readonly listingSlug: string;
    readonly says: ClaimRecord["says"];
    readonly word: string;
    readonly at: Date;
  }): Promise<ClaimRecord>;
  startedSince(userId: string, since: Date): Promise<number>;
  /** Locks it. */
  get(id: string): Promise<ClaimRecord>;
  mine(userId: string, listingSlug: string): Promise<ClaimRecord | null>;
  /** Another way to prove it. Whatever held before does not count for this one. */
  setMethod(
    id: string,
    o: {
      readonly method: Proof;
      readonly callAt?: Date | null;
      readonly fileKey?: string;
      readonly number?: string;
    },
  ): Promise<void>;
  /** One more code or call is on its way. It counts from the press, so that two quick ones are still one. */
  counted(id: string, at: Date): Promise<void>;
  codeSent(
    id: string,
    o: { readonly hash: string; readonly until: Date; readonly to: string },
  ): Promise<void>;
  /** One more wrong try. Returns how many there were. */
  wrongCode(id: string): Promise<number>;
  proofHolds(id: string, by: string, at: Date): Promise<void>;
  close(
    id: string,
    status: "approved" | "rejected" | "expired",
    o: { readonly at: Date; readonly by: string; readonly note?: string },
  ): Promise<void>;
  /** The owner said no, or nothing. The claim goes on, and only the license settles it now. */
  goOn(id: string): Promise<void>;
  /** We ask the owner of the page. */
  askOwner(claim: ClaimRecord, answerBy: Date, at: Date): Promise<void>;
  /** The page becomes a shop without orders, and this person its owner. */
  makeShop(claim: ClaimRecord, at: Date): Promise<{ readonly roasteryId: string }>;
  /** Somebody else says that this shop is theirs, and has sent a proof. Nobody has settled it yet. */
  isOpenFor(shopId: string): Promise<boolean>;
  callsDue(at: Date): Promise<string[]>;
  /** Claims whose owner did not answer in time, and claims nobody went on with. */
  overdue(at: Date, quietSince: Date): Promise<string[]>;
  suggest(o: {
    readonly name: string;
    readonly address: string;
    readonly web: string | null;
    readonly personName: string;
    readonly email: string;
    readonly at: Date;
  }): Promise<{ readonly id: string }>;
}

/** Something waits for one of us. We hear it at once, without a noise, and find it on Web 10.1. */
export const weLook = (what: "claim" | "license" | "opening" | "suggestion" | "listing_report", id: string) =>
  ({ kind: "alarm", about: { what: "to_check", of: what, id } }) as const;

/** A shop that we typed in is theirs from now on: by our button (Web 6.20), or because they proved it in another way. */
export async function takePrepared(tx: Tx, p: PreparedRecord, userId: string, at: Date): Promise<void> {
  await tx.prepared.take(p.shopId, userId, at);
  const s = await tx.setups.get(p.shopId);
  // Nobody had to look at the license while it was only our draft.
  if (s.papers.some((x) => x.waiting)) await tx.outbox.add(weLook("license", p.shopId));
}

interface ClaimDeps {
  readonly unit: UnitOfWork<Tx>;
  readonly clock: Clock;
  readonly secrets: Secrets;
}

export const CLAIM_CODE_DIGITS = 6;
export const CLAIM_CODE_TRIES = 5;
/** Codes and calls in one day: to one page, however many people ask, and for one person, however many pages. */
const MOST_SENDS = { listing: 3, person: 5 } as const;
const SEND_AGAIN_SECONDS = 60;
const MOST_CLAIMS_A_DAY = 5;
/** A claim nobody went on with ends after a month. */
const CLAIM_DAYS = 30;

const later = (at: Date, ms: number): Date => new Date(at.getTime() + ms);
const DAY = 86_400_000;

/** "This is mine", or "I work there" (Web 6.3, 6.14). */
export const makeStartClaim =
  (deps: ClaimDeps) =>
  (
    who: Claimant,
    o: { readonly listingSlug: string; readonly name: string; readonly says: ClaimRecord["says"] },
  ): Promise<ClaimSeen> =>
    deps.unit.run(SYSTEM, async (tx) => {
      const at = deps.clock.now();
      const before = await tx.claims.mine(who.userId, o.listingSlug);
      if (!before && (await tx.claims.startedSince(who.userId, later(at, -DAY))) >= MOST_CLAIMS_A_DAY) {
        throw new Refused("too_often");
      }
      const claim = await tx.claims.start({
        who,
        name: o.name.trim(),
        listingSlug: o.listingSlug,
        says: o.says,
        word: `eightblocks-${deps.secrets.code(4)}`,
        at,
      });
      // Whoever works there can be the one who has bought it.
      const known = claim.listing.roasteryId && (await tx.team.member(claim.listing.roasteryId, who.userId));
      if (known && (known.role === "owner" || o.says === "works_there")) return seen(claim, "yours");
      // Whoever works there proves nothing: the owner knows them, or not.
      if (claim.says === "works_there" && claim.listing.roasteryId) return settle(tx, claim, at);
      if (claim.status === "pending" && isTheirAddress(claim)) {
        // They signed in with the address on their website, so they have typed a code from that inbox already.
        await tx.claims.setMethod(claim.id, { method: "email_code" });
        await tx.claims.proofHolds(claim.id, "rule", at);
        return settle(tx, { ...claim, method: "email_code", proofHeldAt: at }, at);
      }
      return seen(claim, stepOfClaim(claim, at));
    });

const isTheirAddress = (c: ClaimRecord): boolean =>
  c.listing.contactEmail !== null && c.listing.contactEmail.toLowerCase() === c.email.toLowerCase();

export interface ClaimSeen {
  readonly id: string;
  readonly step: ClaimStep;
  readonly status: ClaimRecord["status"];
  readonly shopSlug: string | null;
}
const seen = (c: ClaimRecord, step: ClaimStep, shopSlug: string | null = null): ClaimSeen => ({
  id: c.id,
  step,
  status: c.status,
  shopSlug: shopSlug ?? (step === "yours" || step === "on_the_team" ? c.listing.slug : null),
});

/** Where a claim stands at this moment. */
export function stepOfClaim(c: ClaimRecord, at: Date): ClaimStep {
  if (c.status === "approved")
    return c.says === "owner" && (c.asked?.answer !== "staff" || c.method === "license")
      ? "yours"
      : "on_the_team";
  if (c.status === "rejected" || c.status === "expired") return "refused";
  const answer = c.asked?.answer ?? null;
  return nextClaimStep(
    {
      proof: c.method ?? "email_code",
      proofHolds: c.proofHeldAt ? true : null,
      hasOwner: c.listing.roasteryId !== null,
      says: c.says,
      ownerAnswer: answer === "unknown_person" ? "no" : answer,
      // The days run from the moment the owner was asked.
      daysSinceAsked: c.asked ? Math.max(1, Math.floor((at.getTime() - c.asked.at.getTime()) / DAY)) : 0,
    },
    c.rules.ownerAnswerDays,
  );
}

/**
 * Somebody has bought a roastery that had left. They open it like the first time, with nothing of whoever had it before: not the team, the tablets, the
 * bank or the name. One that we have ended stays closed until one of us takes that back.
 */
async function beginsAnew(tx: Tx, shopId: string, userId: string, at: Date): Promise<void> {
  const before = (await tx.team.members(shopId)).filter((m) => m.role === "owner" && m.userId !== userId);
  await tx.team.onlyFor(shopId, userId, at);
  await payUntilNow(tx, shopId, at);
  await tx.team.startOver(shopId, at);
  if (!(await tx.ourShops.noticeOf(shopId))?.byUs) await tx.ourShops.comeBack(shopId, at);
  for (const { userId: who } of before)
    await tx.outbox.add({
      kind: "email",
      email: "handed_over_roastery",
      about: { roasteryId: shopId, userId, before: who, by: "license" },
    });
}

/** Does what the next step says. Everything that lets somebody in goes through here. */
async function settle(tx: Tx, claim: ClaimRecord, at: Date, by = "rule"): Promise<ClaimSeen> {
  const step = stepOfClaim(claim, at);
  const { roasteryId } = claim.listing;
  switch (step) {
    case "yours": {
      if (roasteryId) {
        // The owner said yes to a second one, or one of us compared the license.
        const known = await tx.team.member(roasteryId, claim.userId);
        const hasLeft = (await tx.setups.get(roasteryId)).status === "offboarded";
        if (known?.role !== "owner") {
          if (known) await tx.team.change(roasteryId, claim.userId, { role: "owner" });
          else await tx.team.add(roasteryId, claim.userId, "owner", at);
          // Whoever had the page before hears it from us, and not from the page.
          await tx.outbox.add({
            kind: "email",
            email: "joined_the_team",
            about: { roasteryId, userId: claim.userId },
          });
        }
        if (hasLeft && claim.method === "license") await beginsAnew(tx, roasteryId, claim.userId, at);
      } else {
        // We may have typed it in for them after a visit. Then this proof is as good as the button in our email.
        const typed = await tx.prepared.ofPage(claim.listing.id);
        if (typed) await takePrepared(tx, typed, claim.userId, at);
        else await tx.claims.makeShop(claim, at);
      }
      await tx.claims.close(claim.id, "approved", { at, by });
      await tx.outbox.add({ kind: "email", email: "page_is_yours", about: { claimId: claim.id } });
      return seen(claim, "yours", claim.listing.slug);
    }
    case "on_the_team": {
      if (roasteryId && !(await tx.team.member(roasteryId, claim.userId))) {
        const role = claim.asked?.answer === "owner" ? "owner" : "staff";
        await tx.team.add(roasteryId, claim.userId, role, at);
        await tx.outbox.add({
          kind: "email",
          email: "joined_the_team",
          about: { roasteryId, userId: claim.userId },
        });
      }
      await tx.claims.close(claim.id, "approved", { at, by });
      return seen(claim, "on_the_team", claim.listing.slug);
    }
    case "ask_owner": {
      await tx.claims.askOwner(claim, later(at, claim.rules.ownerAnswerDays * DAY), at);
      await tx.outbox.add({ kind: "email", email: "someone_asks", about: { claimId: claim.id } });
      return { ...seen(claim, "wait_for_owner"), status: "waiting_owner" };
    }
    case "refused": {
      await tx.claims.close(claim.id, "rejected", { at, by });
      await tx.outbox.add({ kind: "email", email: "claim_refused", about: { claimId: claim.id } });
      return { ...seen(claim, "refused"), status: "rejected" };
    }
    case "person_checks": {
      if (claim.status === "waiting_owner") {
        await tx.claims.goOn(claim.id);
        if (claim.method !== "license") {
          await tx.outbox.add({
            kind: "email",
            email: "claim_needs_license",
            about: { claimId: claim.id },
          });
          return { ...seen(claim, step), status: "pending" };
        }
      }
      await tx.outbox.add(weLook("claim", claim.id));
      return { ...seen(claim, step), status: "pending" };
    }
    default:
      return seen(claim, step);
  }
}

async function open(tx: Tx, who: Claimant, id: string): Promise<ClaimRecord> {
  const claim = await tx.claims.get(id);
  if (claim.userId !== who.userId) throw new NotFound("claim");
  if (claim.status !== "pending") throw new Refused("too_late", { why: claim.status });
  return claim;
}

/** Counted at the press. If it was one too many, nothing of it is written down. */
async function maySend(tx: Tx, c: ClaimRecord, at: Date): Promise<void> {
  if (c.lastSentAt && at.getTime() - c.lastSentAt.getTime() < SEND_AGAIN_SECONDS * 1000) {
    throw new Refused("too_often", { why: "a_minute" });
  }
  const today = new Date(Math.floor(at.getTime() / DAY) * DAY);
  if (
    (await tx.count(`claim_code:listing:${c.listing.id}`, today)) > MOST_SENDS.listing ||
    (await tx.count(`claim_code:person:${c.userId}`, today)) > MOST_SENDS.person
  ) {
    throw new Refused("too_often", { why: "many" });
  }
}

/** "Send the code": to the address on their website (Web 6.4, 5.19). The worker makes the code when it writes. */
export const makeClaimByEmail =
  ({ unit, clock }: Omit<ClaimDeps, "secrets">) =>
  (who: Claimant, id: string): Promise<void> =>
    unit.run(SYSTEM, async (tx) => {
      const at = clock.now();
      const claim = await open(tx, who, id);
      if (!claim.listing.contactEmail) throw new Refused("invalid_request", { why: "no_email" });
      await maySend(tx, claim, at);
      await tx.claims.setMethod(id, { method: "email_code" });
      await tx.claims.counted(id, at);
      await tx.outbox.add({
        kind: "email",
        email: "claim_code",
        about: { claimId: id, round: String(claim.sends + 1) },
      });
    });

/** "Call the shop", now or when it opens (Web 6.16). */
export const makeClaimByPhone =
  ({ unit, clock, phone }: Omit<ClaimDeps, "secrets"> & { readonly phone: PhoneCaller }) =>
  (who: Claimant, id: string, callAt: Date | null): Promise<void> =>
    unit.run(SYSTEM, async (tx) => {
      const at = clock.now();
      const claim = await open(tx, who, id);
      if (!claim.listing.phone || !phone.ready) throw new Refused("invalid_request", { why: "no_phone" });
      await maySend(tx, claim, at);
      if (callAt && (callAt <= at || callAt > later(at, 7 * DAY))) {
        throw new Refused("invalid_request", { why: "when" });
      }
      await tx.claims.setMethod(id, { method: "phone_code", callAt });
      if (!callAt) await ringNow(tx, claim, at);
    });

async function ringNow(tx: Tx, claim: ClaimRecord, at: Date): Promise<void> {
  await tx.claims.counted(claim.id, at);
  await tx.outbox.add({ kind: "call", about: { claimId: claim.id, round: String(claim.sends + 1) } });
}

/**
 * Six numbers that nobody can guess, and the same ones for the same press. If an answer gets lost, the phone rings twice or the letter is
 * written twice, and what they have heard or read has to stay right.
 */
export function claimNumbers(secrets: Pick<Secrets, "fingerprint">, claimId: string, round: string): string {
  let n = 0;
  for (const letter of secrets.fingerprint(`numbers:${claimId}:${round}`))
    n = (n * 31 + letter.charCodeAt(0)) % 10 ** CLAIM_CODE_DIGITS;
  return String(n).padStart(CLAIM_CODE_DIGITS, "0");
}

/** The worker rings. The numbers are made now, so nobody ever stored them. */
export const makeRingShop =
  ({ unit, clock, secrets, phone }: ClaimDeps & { readonly phone: PhoneCaller }) =>
  async (id: string, round: string): Promise<void> => {
    const code = claimNumbers(secrets, id, round);
    const claim = await unit.run(SYSTEM, async (tx) => {
      const c = await tx.claims.get(id);
      const to = c.listing.phone;
      // Only the newest press rings.
      if (c.status !== "pending" || c.method !== "phone_code" || !to || String(c.sends) !== round)
        return null;
      await tx.claims.codeSent(id, {
        hash: secrets.fingerprint(`${id}:${code}`),
        until: later(clock.now(), CLAIM_CODE_MINUTES * 60_000),
        to,
      });
      return { ...c, to };
    });
    if (!claim) return;
    await phone.call({ to: claim.to, code, shop: claim.listing.name });
  };

/** "Call me tomorrow at 8:00 am." */
export const makeRingWhenDue =
  ({ unit, clock }: Omit<ClaimDeps, "secrets">) =>
  async (): Promise<number> => {
    const at = clock.now();
    const due = await unit.run(SYSTEM, (tx) => tx.claims.callsDue(at));
    return oneByOne(due, (id) =>
      unit.run(SYSTEM, async (tx) => {
        // Somebody has taken another way meanwhile.
        if (!(await tx.claims.callsDue(at)).includes(id)) return 0;
        await tx.claims.setMethod(id, { method: "phone_code", callAt: null });
        await ringNow(tx, await tx.claims.get(id), at);
        return 1;
      }),
    );
  };

/** Six numbers, from the email or the call (Web 6.12, 6.16). */
export const makeTypeClaimCode =
  ({ unit, clock, secrets }: ClaimDeps) =>
  async (who: Claimant, id: string, typed: string): Promise<ClaimSeen> => {
    const at = clock.now();
    // A wrong try is written down also when the answer is no, so the no comes after the transaction.
    const result = await unit.run(SYSTEM, async (tx) => {
      const claim = await open(tx, who, id);
      if (
        !claim.codeHash ||
        !claim.codeUntil ||
        claim.codeUntil <= at ||
        claim.codeTries >= CLAIM_CODE_TRIES
      ) {
        return "ended" as const;
      }
      const code = typed.replace(/\D/g, "");
      if (secrets.fingerprint(`${id}:${code}`) !== claim.codeHash) {
        const tries = await tx.claims.wrongCode(id);
        return tries >= CLAIM_CODE_TRIES ? ("ended" as const) : { left: CLAIM_CODE_TRIES - tries };
      }
      await tx.claims.proofHolds(id, "rule", at);
      return settle(tx, { ...claim, proofHeldAt: at }, at);
    });
    if (result === "ended") throw new Refused("code_ended");
    if ("left" in result) throw new Refused("code_wrong", { left: result.left });
    return result;
  };

/** "I put the word there": we look at their website right away (Web 6.17). */
export const makeLookForWord =
  ({ unit, clock, webPages }: Omit<ClaimDeps, "secrets"> & { readonly webPages: WebPages }) =>
  async (who: Claimant, id: string): Promise<ClaimSeen> => {
    const claim = await unit.run(SYSTEM, async (tx) => {
      const c = await open(tx, who, id);
      if (!c.listing.website) throw new Refused("invalid_request", { why: "no_website" });
      await tx.claims.setMethod(id, { method: "website_word" });
      return c;
    });
    const words = await webPages.words(claim.listing.website ?? "");
    // Their website is down. That is nobody's mistake, and one more look costs nothing.
    if (words === null) throw new Refused("code_wrong", { why: "no_answer" });
    if (!words.toLowerCase().includes(claim.word)) throw new Refused("code_wrong", { why: "not_there" });
    return unit.run(SYSTEM, async (tx) => {
      const at = clock.now();
      const now = await open(tx, who, id);
      await tx.claims.proofHolds(id, "rule", at);
      return settle(tx, { ...now, method: "website_word", proofHeldAt: at }, at);
    });
  };

/** Instagram, a visit, or the license: one of us looks (Web 6.17, 6.10). */
export const makeClaimForPerson =
  ({ unit, clock }: Omit<ClaimDeps, "secrets">) =>
  (
    who: Claimant,
    id: string,
    o:
      | { readonly method: "instagram" }
      | { readonly method: "in_person"; readonly callAt: Date | null }
      | { readonly method: "license"; readonly uploadId: string; readonly number: string },
  ): Promise<ClaimSeen> =>
    // As the person: a file is only theirs if they sent it.
    unit.run({ kind: "user", userId: who.userId }, async (tx) => {
      const claim = await open(tx, who, id);
      if (o.method === "license") {
        const [fileKey] = await tx.uploads.use([o.uploadId], "license", clock.now());
        if (!fileKey) throw new Refused("invalid_request", { why: "file" });
        await tx.claims.setMethod(id, { method: "license", fileKey, number: o.number });
      } else {
        await tx.claims.setMethod(id, {
          method: o.method,
          ...(o.method === "in_person" ? { callAt: o.callAt } : {}),
        });
      }
      await tx.outbox.add(weLook("claim", id));
      return seen({ ...claim, method: o.method }, "person_checks");
    });

/** One of us has compared the paper, read the message, or stood in the shop (Web 10.9). */
export const makeDecideClaim =
  ({ unit, clock }: Omit<ClaimDeps, "secrets">) =>
  (us: { readonly email: string }, id: string, yes: boolean, note: string | null): Promise<void> =>
    unit.run(SYSTEM, async (tx) => {
      const at = clock.now();
      const claim = await tx.claims.get(id);
      if (claim.status !== "pending" && claim.status !== "waiting_owner") throw new Refused("too_late");
      if (!yes) {
        await tx.claims.close(id, "rejected", { at, by: us.email, ...(note ? { note } : {}) });
        await tx.outbox.add({ kind: "email", email: "claim_refused", about: { claimId: id } });
      } else {
        await tx.claims.proofHolds(id, us.email, at);
        await settle(tx, { ...claim, proofHeldAt: at }, at, us.email);
      }
      await tx.ourLog.write({
        by: us.email,
        what: yes ? "claim_yes" : "claim_no",
        about: { kind: "listing", id: claim.listing.slug },
        after: { person: claim.personName, says: claim.says, method: claim.method },
        because: note,
        at,
      });
    });

/** "Yes, as staff", "Yes, as an owner", "I do not know this person" (Web 6.22). */
export const makeAnswerAccessRequest =
  ({ unit, clock }: Omit<ClaimDeps, "secrets">) =>
  async (m: Member, id: string, answer: "staff" | "owner" | "unknown_person"): Promise<void> => {
    const at = clock.now();
    const claimId = await unit.run(asPerson(m), async (tx) => {
      const request = await tx.team.request(m.shopId, id);
      if (!request) throw new NotFound("request");
      if (request.answered) throw new Refused("too_late");
      await tx.team.answerRequest(id, answer, m.userId, at);
      return request.claimId;
    });
    if (!claimId) return;
    await unit.run(SYSTEM, async (tx) => {
      const claim = await tx.claims.get(claimId);
      if (claim.status === "waiting_owner") await settle(tx, claim, at, m.userId);
    });
  };

/** Every ten minutes: owners who said nothing, and claims nobody went on with. */
export const makeCloseClaims =
  ({ unit, clock }: Omit<ClaimDeps, "secrets">) =>
  async (): Promise<number> => {
    const at = clock.now();
    const due = await unit.run(SYSTEM, (tx) => tx.claims.overdue(at, later(at, -CLAIM_DAYS * DAY)));
    return oneByOne(due, (id) =>
      unit.run(SYSTEM, async (tx) => {
        const claim = await tx.claims.get(id);
        if (claim.status === "waiting_owner") await settle(tx, claim, at);
        else if (claim.status === "pending") await tx.claims.close(id, "expired", { at, by: "rule" });
        else return 0;
        return 1;
      }),
    );
  };

/** "Not listed?" One of us looks within a day (Web 6.13). */
export const makeSuggestRoastery =
  ({ unit, clock }: Omit<ClaimDeps, "secrets">) =>
  (o: {
    readonly name: string;
    readonly address: string;
    readonly web: string | null;
    readonly personName: string;
    readonly email: string;
  }): Promise<void> =>
    unit.run(SYSTEM, async (tx) => {
      const { id } = await tx.claims.suggest({ ...o, at: clock.now() });
      await tx.outbox.add(weLook("suggestion", id));
    });
