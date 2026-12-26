import { invitePoints, inviteWord } from "../../points/invite";
import { worthOf } from "../../points/points";
import type { UnitOfWork } from "../../ports/unit-of-work";
import type { Clock } from "../../shared/clock";
import type { Cents } from "../../shared/money";
import { NotFound } from "../../shared/refused";
import { SYSTEM } from "../../shared/who";
import { oneByOne } from "../one-by-one";
import type { CheckoutRecord, Person, Tx } from "../tx";

// Bring a friend (Web 12.10). The browser of the friend remembers the word of the link. The first payment of somebody new keeps
// it, and ten minutes after they have the coffee both get their points, together with those of the order.

const YEAR = 365 * 86_400_000;

export interface InviteSender {
  readonly userId: string;
  readonly email: string;
  /** Only this one is ever shown. */
  readonly firstName: string;
}
export interface InviteUse {
  readonly checkoutId: string;
  /** Null: they have deleted their account. */
  readonly sender: string | null;
  /** Null: they paid without an account, and have none yet. */
  readonly friend: string | null;
  readonly forFriend: number;
  readonly forSender: number;
  readonly friendHas: boolean;
  readonly senderHas: boolean;
}
export interface InvitesBrought {
  /** Friends who paid, also those whose coffee is still on its way. */
  readonly joined: number;
  readonly waiting: number;
  /** Points that came of it so far. */
  readonly points: number;
}

export interface Invites {
  /** Null: nobody has this word, or their account is stopped. */
  sender(word: string): Promise<InviteSender | null>;
  wordOf(userId: string): Promise<string | null>;
  /** Words that begin like this one. */
  taken(like: string): Promise<readonly string[]>;
  /** False: somebody else took the word in this second. */
  take(userId: string, word: string, at: Date): Promise<boolean>;
  /** Has bought through us before, by account, email, card or address. */
  knowsUs(checkoutId: string): Promise<boolean>;
  hasBought(person: Person): Promise<boolean>;
  brought(word: string, since: Date): Promise<number>;
  keep(o: {
    readonly checkoutId: string;
    readonly word: string;
    readonly forFriend: number;
    readonly forSender: number;
    readonly at: Date;
  }): Promise<void>;
  result(userId: string): Promise<InvitesBrought>;
  /** Payments whose friend has had the coffee since before this moment, and somebody still waits for points. */
  toCome(hadBefore: Date, paidAfter: Date): Promise<readonly string[]>;
  /** Locks it. */
  get(checkoutId: string): Promise<InviteUse | null>;
  has(checkoutId: string, who: "friend" | "sender", at: Date): Promise<void>;
  /** Nothing of the payment ever arrived: the next one of this friend is the first one again. */
  dropDead(): Promise<number>;
}

export interface MyInvite extends InvitesBrought {
  readonly word: string;
  /** For each of the two. */
  readonly each: number;
  readonly eachWorth: Cents;
  readonly worth: Cents;
}
export interface InviteSeen {
  readonly from: string;
  readonly points: number;
  readonly worth: Cents;
  /** `sender`: their own link. `known`: it is for people who have never ordered here. */
  readonly you: "new" | "sender" | "known";
}

export function makeInvites({ unit, clock }: { readonly unit: UnitOfWork<Tx>; readonly clock: Clock }) {
  return {
    /** Their own link and what came of it. The first look gives them a word. Null: nobody can invite right now. */
    mine: (userId: string): Promise<MyInvite | null> =>
      unit.run(SYSTEM, async (tx) => {
        const now = clock.now();
        const policy = await tx.points.policy(now);
        if (policy.forAFriend === 0) return null;
        const person = await tx.accounts.get(userId);
        if (!person) throw new NotFound("account");
        let word = await tx.invites.wordOf(userId);
        while (!word) {
          const taken = new Set(await tx.invites.taken(inviteWord(person.name, () => false)));
          const wish = inviteWord(person.name, (w) => taken.has(w));
          if (await tx.invites.take(userId, wish, now)) word = wish;
        }
        const result = await tx.invites.result(userId);
        return {
          ...result,
          word,
          each: policy.forAFriend,
          eachWorth: worthOf(policy.forAFriend, policy),
          worth: worthOf(result.points, policy),
        };
      }),

    /** What stands on the page of a link. Null: it leads nowhere any more. */
    look: (word: string, person: Person): Promise<InviteSeen | null> =>
      unit.look(SYSTEM, async (tx) => {
        const sender = await tx.invites.sender(word.toLowerCase());
        const policy = await tx.points.policy(clock.now());
        if (!sender || policy.forAFriend === 0) return null;
        const you = isSender(sender, person)
          ? "sender"
          : (await tx.invites.hasBought(person))
            ? "known"
            : "new";
        return {
          from: sender.firstName,
          points: policy.forAFriend,
          worth: worthOf(policy.forAFriend, policy),
          you,
        };
      }),
  };
}

const isSender = (sender: InviteSender, person: Person): boolean =>
  sender.userId === person.userId || sender.email.toLowerCase() === person.email?.toLowerCase();

/** A payment went through. If it is the first one of somebody who came through a friend, we keep that. */
export async function keepInvite(tx: Tx, checkout: CheckoutRecord, now: Date): Promise<void> {
  const word = checkout.wish.invitedBy;
  if (!word) return;
  const sender = await tx.invites.sender(word);
  if (!sender) return;
  const points = invitePoints({
    isSender: isSender(sender, checkout.person),
    knowsUs: await tx.invites.knowsUs(checkout.id),
    points: (await tx.points.policy(now)).forAFriend,
    brought: await tx.invites.brought(word, new Date(now.getTime() - YEAR)),
  });
  if (!points) return;
  await tx.invites.keep({
    checkoutId: checkout.id,
    word,
    forFriend: points.friend,
    forSender: points.sender,
    at: now,
  });
}

/** Friends who have their first coffee: both get what stood on the page that day. A friend without an account can still make one. */
export async function invitesArrive(unit: UnitOfWork<Tx>, now: Date, hadBefore: Date): Promise<number> {
  const waiting = await unit.run(SYSTEM, async (tx) => {
    await tx.invites.dropDead();
    return tx.invites.toCome(hadBefore, new Date(now.getTime() - YEAR));
  });
  return oneByOne(waiting, (id) =>
    unit.run(SYSTEM, async (tx) => {
      const use = await tx.invites.get(id);
      if (!use) return 0;
      // Always in the same order, so two of them never wait for each other.
      for (const userId of [use.friend, use.sender].filter((u): u is string => u !== null).sort())
        await tx.points.lock(userId);
      if (use.friend && !use.friendHas) {
        await tx.points.add({ userId: use.friend, points: use.forFriend, because: "invited", at: now });
        await tx.invites.has(id, "friend", now);
      }
      if (!use.senderHas) {
        if (use.sender && use.forSender > 0)
          await tx.points.add({ userId: use.sender, points: use.forSender, because: "invite", at: now });
        await tx.invites.has(id, "sender", now);
      }
      return 1;
    }),
  );
}
