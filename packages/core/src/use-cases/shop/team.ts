import type { Secrets } from "../../ports/secrets";
import type { UnitOfWork } from "../../ports/unit-of-work";
import type { Clock } from "../../shared/clock";
import { NotFound, Refused } from "../../shared/refused";
import { SYSTEM } from "../../shared/who";
import type { TeamRole } from "../../team/role";
import { payUntilNow } from "../money/payouts";
import type { Member } from "../orders/shop";
import type { Tx } from "../tx";
import { asPerson } from "./coffees";
import type { EndedInvite } from "./what-ends";

export type { TeamRole };

// Who works at a shop, who may come in, and handing it over (Web 9.4, 9.7, 6.15, 6.22). Only an owner changes any of
// it, and the database keeps at least one owner at every shop (docs/OWNERS.md, part 6).

export type AlertTopic =
  | "new_order_each"
  | "new_orders_daily"
  | "browser_sound"
  | "pickup_waiting"
  | "problem"
  | "monday_review"
  | "order_green"
  | "bank_low"
  | "batch_loss"
  | "tax_date"
  | "regular_quiet"
  | "green_price"
  | "season_dates";

const LEADS: readonly TeamRole[] = ["owner", "manager"];
/** Whoever hands bags over. */
const COUNTER: readonly TeamRole[] = [...LEADS, "staff"];
/**
 * Who can hear of what (docs/JOBS_AND_MESSAGES.md, part 3). The pages show these switches to these people, and the emails go to the same
 * ones, so there is no switch without effect. Emails about new orders say what the shop gets for them, so staff are not asked.
 */
const HEARD_BY: Readonly<Record<AlertTopic, readonly TeamRole[]>> = {
  new_order_each: LEADS,
  new_orders_daily: LEADS,
  browser_sound: COUNTER,
  pickup_waiting: COUNTER,
  problem: LEADS,
  monday_review: LEADS,
  order_green: LEADS,
  bank_low: LEADS,
  batch_loss: LEADS,
  tax_date: [...LEADS, "accountant"],
  regular_quiet: LEADS,
  green_price: LEADS,
  season_dates: LEADS,
};
export const mayHear = (topic: AlertTopic, role: TeamRole): boolean => HEARD_BY[topic].includes(role);

/** Lines of the Monday review, and one email a day, are only for whoever wants them. */
const OFF_AT_FIRST: readonly AlertTopic[] = ["new_orders_daily", "regular_quiet", "green_price"];

/**
 * Without an answer of their own. One owner's phone that rings for each order is enough, so a manager asks for it. Staff and the accountant
 * get no email from us that they have not asked for.
 */
export function hearsAtFirst(topic: AlertTopic, role: TeamRole): boolean {
  if (!mayHear(topic, role) || OFF_AT_FIRST.includes(topic)) return false;
  if (topic === "new_order_each") return role === "owner";
  return LEADS.includes(role) || topic === "browser_sound";
}

export interface TeamMember {
  readonly userId: string;
  readonly role: TeamRole;
  readonly seesReview: boolean;
  readonly answersCustomers: boolean;
}

/** Somebody may come in: a new person for the team, or the new owner of the whole roastery. */
export interface Welcome {
  readonly id: string;
  readonly kind: "invite" | "handover";
  readonly shop: { readonly id: string; readonly slug: string; readonly name: string };
  readonly email: string;
  readonly role: TeamRole;
  readonly by: { readonly userId: string; readonly name: string };
  readonly expiresAt: Date;
  readonly state: "open" | "used" | "cancelled" | "not_confirmed";
}

export interface AccessRequest {
  readonly id: string;
  readonly shopId: string;
  readonly claimId: string | null;
  readonly userId: string | null;
  readonly email: string;
  readonly says: "owner" | "works_there";
  readonly answered: boolean;
}

export interface Team {
  /** What this person does here. Everybody may ask about themselves. */
  roleOf(shopId: string, userId: string): Promise<TeamRole | null>;
  /** May they write to a customer? Owner and manager always, and staff if the owner lets them ("May answer customers"). */
  mayWrite(shopId: string, userId: string): Promise<boolean>;
  /** Locks the row. Null: not on this team. */
  member(shopId: string, userId: string): Promise<TeamMember | null>;
  members(shopId: string): Promise<(TeamMember & { readonly email: string })[]>;
  /** A new one for the same address takes the place of the old one. */
  invite(o: {
    readonly shopId: string;
    readonly email: string;
    readonly role: TeamRole;
    readonly by: string;
    readonly until: Date;
    readonly at: Date;
  }): Promise<{ readonly id: string }>;
  /** How many were sent since then, so that nobody writes to strangers with our name. */
  invitedSince(shopId: string, since: Date): Promise<number>;
  invites(
    shopId: string,
  ): Promise<{ readonly id: string; readonly email: string; readonly role: TeamRole }[]>;
  /** Invites of all shops that nobody opened in their week, and that ended a few days ago at most. */
  endedInvites(now: Date): Promise<readonly EndedInvite[]>;
  /** Everything that was sent to the address of this one. "Send again" a second ago made a newer one. */
  takeInviteBack(shopId: string, id: string, at: Date): Promise<void>;
  welcome(kind: Welcome["kind"], id: string): Promise<Welcome | null>;
  /** The invite is used up. False: somebody was faster. */
  accepted(w: Welcome, at: Date): Promise<boolean>;
  add(shopId: string, userId: string, role: TeamRole, at: Date): Promise<void>;
  change(shopId: string, userId: string, set: Partial<Omit<TeamMember, "userId">>): Promise<void>;
  remove(shopId: string, userId: string): Promise<void>;
  setAlerts(
    shopId: string,
    userId: string,
    alerts: Readonly<Partial<Record<AlertTopic, boolean>>>,
  ): Promise<void>;
  /** "Hand over the roastery". One at a time. */
  handOver(o: {
    readonly shopId: string;
    readonly from: string;
    readonly to: string;
    readonly until: Date;
    readonly at: Date;
  }): Promise<{ readonly id: string }>;
  openHandOver(
    shopId: string,
  ): Promise<{ readonly id: string; readonly from: string; readonly to: string } | null>;
  confirmHandOver(id: string, at: Date): Promise<void>;
  cancelHandOver(id: string, at: Date): Promise<void>;
  /** A new owner signs again and connects their own bank. What was earned before goes to the old one. */
  startOver(shopId: string, at: Date): Promise<void>;
  request(shopId: string, id: string): Promise<AccessRequest | null>;
  answerRequest(
    id: string,
    answer: "staff" | "owner" | "unknown_person",
    by: string,
    at: Date,
  ): Promise<void>;
}

interface TeamDeps {
  readonly unit: UnitOfWork<Tx>;
  readonly clock: Clock;
}
type WithSecrets = TeamDeps & { readonly secrets: Secrets };

/** An invite works for a week (Web 5.21). */
export const INVITE_DAYS = 7;
const MOST_INVITES_A_DAY = 20;
const daysLater = (at: Date, days: number): Date => new Date(at.getTime() + days * 86_400_000);

/** What stands behind the button of an invite. The words are signed, so nobody can write one themselves. */
export const linkOf = (secrets: Secrets, w: Pick<Welcome, "kind" | "id">): string =>
  secrets.sign(`${w.kind}:${w.id}`);

export const makeInvite =
  ({ unit, clock }: TeamDeps) =>
  (m: Member, o: { readonly email: string; readonly role: TeamRole }): Promise<{ readonly id: string }> =>
    unit.run(asPerson(m), async (tx) => {
      const at = clock.now();
      const email = o.email.trim().toLowerCase();
      if ((await tx.team.members(m.shopId)).some((x) => x.email.toLowerCase() === email)) {
        throw new Refused("invalid_request", { why: "on_the_team" });
      }
      if ((await tx.team.invitedSince(m.shopId, daysLater(at, -1))) >= MOST_INVITES_A_DAY) {
        throw new Refused("too_often");
      }
      const { id } = await tx.team.invite({
        shopId: m.shopId,
        email,
        role: o.role,
        by: m.userId,
        until: daysLater(at, INVITE_DAYS),
        at,
      });
      await tx.outbox.add({ kind: "email", email: "team_invite", about: { inviteId: id } });
      return { id };
    });

/** "Send again": a new link, and the old one stops. */
export const makeInviteAgain =
  (deps: TeamDeps) =>
  async (m: Member, id: string): Promise<{ readonly id: string }> => {
    const old = await deps.unit.run(asPerson(m), async (tx) =>
      (await tx.team.invites(m.shopId)).find((i) => i.id === id),
    );
    if (!old) throw new NotFound("invite");
    return makeInvite(deps)(m, old);
  };

export const makeTakeInviteBack =
  ({ unit, clock }: TeamDeps) =>
  (m: Member, id: string): Promise<void> =>
    unit.run(asPerson(m), (tx) => tx.team.takeInviteBack(m.shopId, id, clock.now()));

export interface WelcomeSeen {
  readonly kind: Welcome["kind"];
  readonly shop: { readonly slug: string; readonly name: string };
  readonly email: string;
  readonly role: TeamRole;
  readonly by: string;
  readonly state: "open" | "used" | "ended";
  /** Its week is over, and nobody has taken it back: then one press asks for a new one. */
  readonly mayAsk: boolean;
}

/** What the page behind the link says before somebody presses (Web 6.15). */
export const makeLookAtWelcome =
  ({ unit, clock, secrets }: WithSecrets) =>
  (link: string): Promise<WelcomeSeen> =>
    unit.look(SYSTEM, async (tx) => {
      const w = await readWelcome(tx, secrets, link);
      const over = w.expiresAt <= clock.now() || w.state === "cancelled" || w.state === "not_confirmed";
      return {
        kind: w.kind,
        shop: w.shop,
        email: w.email,
        role: w.role,
        by: w.by.name,
        state: w.state === "used" ? "used" : over ? "ended" : "open",
        mayAsk: ranOut(w, clock.now()),
      };
    });
/** Nobody has used it in its week. One that the shop has taken back is another matter. */
const ranOut = (w: Welcome, now: Date): boolean =>
  w.kind === "invite" && w.state === "open" && w.expiresAt <= now;

/** "Ask for a new one" (roasters, rule 67). Whoever has the link may press it, so the owners hear it once a day at most. */
export const makeAskForInvite =
  ({ unit, clock, secrets }: WithSecrets) =>
  (link: string): Promise<void> =>
    unit.run(SYSTEM, async (tx) => {
      const now = clock.now();
      const w = await readWelcome(tx, secrets, link);
      if (!ranOut(w, now)) throw new Refused("too_late", { why: w.state });
      const day = now.toISOString().slice(0, 10);
      if (await tx.once(`invite_wanted:${w.id}:${day}`))
        await tx.outbox.add({ kind: "email", email: "invite_wanted", about: { inviteId: w.id, day } });
    });

/** Whoever comes in is signed in with the address the invite went to, so a link that was passed on opens nothing. */
export const makeAcceptWelcome =
  ({ unit, clock, secrets }: WithSecrets) =>
  (
    person: { readonly userId: string; readonly email: string },
    link: string,
  ): Promise<{ readonly slug: string }> =>
    unit.run(SYSTEM, async (tx) => {
      const at = clock.now();
      const w = await readWelcome(tx, secrets, link);
      if (w.email.toLowerCase() !== person.email.toLowerCase()) {
        throw new Refused("not_yours", { why: "other_email", email: w.email });
      }
      if (w.state === "used") {
        // A second press, or the button in the email once more.
        if (await tx.team.member(w.shop.id, person.userId)) return { slug: w.shop.slug };
        throw new Refused("code_ended");
      }
      if (w.state !== "open" || w.expiresAt <= at) throw new Refused("code_ended");
      if (!(await tx.team.accepted(w, at))) throw new Refused("changed_meanwhile");
      const known = await tx.team.member(w.shop.id, person.userId);
      if (known) await tx.team.change(w.shop.id, person.userId, { role: w.role });
      else await tx.team.add(w.shop.id, person.userId, w.role, at);
      if (w.kind === "handover") {
        // One step for the database: there is an owner before, in between and after.
        if (w.by.userId !== person.userId) await tx.team.remove(w.shop.id, w.by.userId);
        await payUntilNow(tx, w.shop.id, at);
        await tx.team.startOver(w.shop.id, at);
      }
      await tx.outbox.add({
        kind: "email",
        email: w.kind === "handover" ? "handed_over_roastery" : "joined_the_team",
        about: { roasteryId: w.shop.id, userId: person.userId, before: w.by.userId },
      });
      return { slug: w.shop.slug };
    });

async function readWelcome(tx: Tx, secrets: Secrets, link: string): Promise<Welcome> {
  const [kind, id] = (secrets.readSigned(link) ?? "").split(":");
  const w = (kind === "invite" || kind === "handover") && id ? await tx.team.welcome(kind, id) : null;
  if (!w) throw new NotFound("invite");
  return w;
}

export const makeChangeMember =
  ({ unit }: Pick<TeamDeps, "unit">) =>
  (
    m: Member,
    userId: string,
    set: { readonly role?: TeamRole; readonly seesReview?: boolean; readonly answersCustomers?: boolean },
  ): Promise<void> =>
    unit.run(asPerson(m), async (tx) => {
      const them = await tx.team.member(m.shopId, userId);
      if (!them) throw new NotFound("member");
      if (set.role && set.role !== "owner") await keepsAnOwner(tx, m.shopId, them);
      await tx.team.change(m.shopId, userId, set);
    });

/** They are out at once, on every device. What they did stays in the history with their name. */
export const makeRemoveMember =
  ({ unit }: Pick<TeamDeps, "unit">) =>
  (m: Member, userId: string): Promise<void> =>
    unit.run(asPerson(m), async (tx) => {
      const them = await tx.team.member(m.shopId, userId);
      if (!them) throw new NotFound("member");
      await keepsAnOwner(tx, m.shopId, them);
      await tx.team.remove(m.shopId, userId);
    });

async function keepsAnOwner(tx: Tx, shopId: string, them: TeamMember): Promise<void> {
  if (them.role !== "owner") return;
  const owners = (await tx.team.members(shopId)).filter((x) => x.role === "owner");
  if (owners.length < 2) throw new Refused("too_late", { why: "last_owner" });
}

/** What each person wants to hear (Web 9.4 and 18.9). Everybody sets their own. */
export const makeSetAlerts =
  ({ unit }: Pick<TeamDeps, "unit">) =>
  (m: Member, alerts: Readonly<Partial<Record<AlertTopic, boolean>>>): Promise<void> =>
    unit.run(asPerson(m), async (tx) => {
      // One email for each order, or one a day: never both.
      const role = await tx.team.roleOf(m.shopId, m.userId);
      if (!role) throw new NotFound("member");
      const topics = Object.keys(alerts) as AlertTopic[];
      if (topics.some((t) => !mayHear(t, role))) throw new Refused("invalid_request", { field: "alerts" });
      const both = { ...alerts };
      if (alerts.new_orders_daily) both.new_order_each = false;
      if (alerts.new_order_each) both.new_orders_daily = false;
      await tx.team.setAlerts(m.shopId, m.userId, both);
    });

/** "Hand over the roastery". Nothing changes until both say yes. */
export const makeHandOverRoastery =
  ({ unit, clock }: TeamDeps) =>
  (m: Member, to: string): Promise<void> =>
    unit.run(asPerson(m), async (tx) => {
      const at = clock.now();
      const email = to.trim().toLowerCase();
      const me = (await tx.team.members(m.shopId)).find((x) => x.userId === m.userId);
      if (me?.email.toLowerCase() === email) throw new Refused("invalid_request", { why: "yourself" });
      // What they earned has to find their own bank before somebody else's is here.
      const shop = await tx.setups.get(m.shopId);
      if (!shop.bank.canBePaid && (await tx.setups.waitingMoney(m.shopId)) > 0) {
        throw new Refused("too_late", { why: "bank_first" });
      }
      const { id } = await tx.team.handOver({
        shopId: m.shopId,
        from: m.userId,
        to: email,
        until: daysLater(at, INVITE_DAYS),
        at,
      });
      await tx.outbox.add({ kind: "email", email: "hand_over_asked", about: { handOverId: id } });
    });

export const makeConfirmHandOver =
  ({ unit, clock }: TeamDeps) =>
  (m: Member): Promise<void> =>
    unit.run(asPerson(m), async (tx) => {
      const open = await tx.team.openHandOver(m.shopId);
      if (!open || open.from !== m.userId) throw new Refused("too_late");
      await tx.team.confirmHandOver(open.id, clock.now());
      await tx.outbox.add({ kind: "email", email: "new_owner_invite", about: { handOverId: open.id } });
    });

export const makeCancelHandOver =
  ({ unit, clock }: TeamDeps) =>
  (m: Member): Promise<void> =>
    unit.run(asPerson(m), async (tx) => {
      const open = await tx.team.openHandOver(m.shopId);
      if (open) await tx.team.cancelHandOver(open.id, clock.now());
    });
