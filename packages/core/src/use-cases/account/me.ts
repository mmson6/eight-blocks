import { orWithout } from "../../ports/helper-silent";
import type { CardAdded, SavedCard, SavedCards } from "../../ports/saved-cards";
import type { Secrets } from "../../ports/secrets";
import type { ShippingLabels } from "../../ports/shipping-labels";
import type { UnitOfWork } from "../../ports/unit-of-work";
import type { Clock } from "../../shared/clock";
import { TAKE_EMAIL_BACK_DAYS } from "../../shared/limits";
import { ChangedMeanwhile, NotFound, Refused } from "../../shared/refused";
import { SYSTEM, type Who } from "../../shared/who";
import { askAgainFor } from "../regular/plan";
import type { Tx } from "../tx";
import type { AddressChecked, AddressTyped, EmailTopic, TasteAnswers } from "./accounts";

// What somebody changes about themselves (Web 4.3 to 4.6, 4.9, 5.25, 5.44).

export interface MeDeps {
  readonly unit: UnitOfWork<Tx>;
  readonly clock: Clock;
  readonly secrets: Secrets;
  readonly labels: ShippingLabels;
  readonly savedCards: SavedCards;
}

const DAY = 86_400_000;
/** So long the button "No, sign everyone out" works (Web 5.25). */
const SIGN_OUT_LINK_DAYS = 30;
const MOST_ADDRESSES = 20;
const LONGEST_NAME = 80;

const own = (userId: string): Who => ({ kind: "user", userId });

/** The word in the link of 5.44. It can be made again from what is saved, so it is never saved itself. */
export const emailBackToken = (secrets: Secrets, c: { readonly userId: string; readonly at: Date }): string =>
  secrets.sign(`email-back:${c.userId}:${c.at.getTime()}`);

export function makeMe({ unit, clock, secrets, labels, savedCards }: MeDeps) {
  const hashOf = (email: string) => secrets.fingerprint(email.toLowerCase());
  const move = (tx: Tx, from: string, to: string) =>
    tx.accounts.moveAddress(from, to, { from: hashOf(from), to: hashOf(to) });

  async function holderOf(userId: string): Promise<string> {
    const known = await unit.run(SYSTEM, (tx) => tx.accounts.cardHolder(userId));
    if (known) return known;
    const holder = await savedCards.newHolder(`holder:${userId}`);
    return unit.run(SYSTEM, (tx) => tx.accounts.setCardHolder(userId, holder, clock.now()));
  }

  return {
    /** The name they give at the counter. */
    saveName(userId: string, name: string): Promise<void> {
      const typed = name.trim().replace(/\s+/g, " ");
      if (typed === "" || typed.length > LONGEST_NAME)
        throw new Refused("invalid_request", { field: "name" });
      return unit.run(SYSTEM, (tx) => tx.accounts.rename(userId, typed));
    },

    // ---- What they like ---------------------------------------------------------------------------

    saveTaste: (userId: string, answers: TasteAnswers): Promise<void> =>
      unit.run(own(userId), (tx) => tx.accounts.saveTaste(userId, answers, clock.now())),
    tasteFromOrders: (userId: string, on: boolean): Promise<void> =>
      unit.run(SYSTEM, (tx) => tx.accounts.tasteFromOrders(userId, on)),

    // ---- The email address ----------------------------------------------------------------------

    /** The code came to the new address, and the sign-in library changed it. The old one hears about it. */
    emailChanged: (o: {
      readonly userId: string;
      readonly from: string;
      readonly to: string;
    }): Promise<void> =>
      unit.run(SYSTEM, async (tx) => {
        const at = clock.now();
        const id = await tx.accounts.addEmailChange({
          ...o,
          at,
          undoUntil: new Date(at.getTime() + TAKE_EMAIL_BACK_DAYS * DAY),
          tokenHash: secrets.fingerprint(emailBackToken(secrets, { userId: o.userId, at })),
        });
        await move(tx, o.from, o.to);
        await tx.outbox.add({ kind: "email", email: "email_changed", about: { changeId: id } });
      }),

    lookAtEmailChange: (token: string) =>
      unit.look(SYSTEM, async (tx) => {
        const c = await tx.accounts.emailChange(secrets.fingerprint(token));
        if (!c) throw new NotFound("link");
        const state = c.undoneAt
          ? ("undone" as const)
          : c.undoUntil <= clock.now()
            ? ("too_late" as const)
            : ("open" as const);
        return { from: c.from, to: c.to, state };
      }),

    /** "Change it back." Whoever is in the account now is out, with everything they added since. A passkey they may have saved before that. */
    takeEmailBack: (token: string): Promise<void> =>
      unit.run(SYSTEM, async (tx) => {
        const c = await tx.accounts.emailChange(secrets.fingerprint(token));
        if (!c) throw new NotFound("link");
        if (c.undoneAt) return;
        const at = clock.now();
        if (c.undoUntil <= at) throw new Refused("too_late");
        if (!(await tx.accounts.setEmail(c.userId, c.from))) throw new ChangedMeanwhile("This address");
        await tx.accounts.emailChangeUndone(c, at);
        await tx.accounts.endSessions(c.userId, null);
        await tx.accounts.dropWaysSince(c.userId, c.changedAt);
        await tx.accounts.dropPasskeys(c.userId);
        await move(tx, c.to, c.from);
      }),

    // ---- Where they are signed in ---------------------------------------------------------------

    signOutElsewhere: (userId: string, sessionId: string): Promise<void> =>
      unit.run(SYSTEM, (tx) => tx.accounts.endSessions(userId, sessionId)),

    /** "No, sign everyone out", from the email about a new sign-in. */
    signEveryoneOut(token: string): Promise<void> {
      const [, userId, at] = /^end:([^:]+):(.+)$/.exec(secrets.readSigned(token) ?? "") ?? [];
      if (!userId || !at) throw new NotFound("link");
      if (clock.now().getTime() - Date.parse(at) > SIGN_OUT_LINK_DAYS * DAY) throw new Refused("code_ended");
      return unit.run(SYSTEM, async (tx) => {
        await tx.accounts.endSessions(userId, null);
        // Somebody else may have opened a door of their own meanwhile: another account at Google or Apple, or a passkey.
        await tx.accounts.dropWaysSince(userId, new Date(at));
        await tx.accounts.dropPasskeys(userId);
      });
    },

    // ---- Addresses ------------------------------------------------------------------------------

    addresses: (userId: string) => unit.look(own(userId), (tx) => tx.accounts.addresses(userId)),

    /** Asked at the mail first, like in the checkout. The first one is the one they use. */
    async saveAddress(
      userId: string,
      a: AddressTyped & {
        readonly id: string | null;
        readonly isDefault: boolean;
        readonly overruled: boolean;
      },
    ): Promise<string> {
      let checked: AddressChecked = "overruled";
      if (!a.overruled) {
        const answer = await orWithout(() => labels.checkAddress(a), { says: "nothing" } as const);
        if (answer.says !== "fine" && answer.says !== "nothing")
          throw new Refused("address_unclear", { ...answer });
        checked = answer.says === "fine" ? "ok" : "unknown";
      }
      return unit.run(own(userId), async (tx) => {
        const others = await tx.accounts.addresses(userId);
        if (a.id === null && others.length >= MOST_ADDRESSES)
          throw new Refused("too_often", { most: MOST_ADDRESSES });
        const isFirst = others.every((o) => o.id === a.id);
        const at = clock.now();
        const isDefault = a.isDefault || isFirst;
        const id = await tx.accounts.saveAddress(userId, { ...a, checked, isDefault, at });
        // The box of a regular order that we have named already goes there, too, and a label to there can cost something else.
        if (a.id) await askAgainFor(tx, { userId, addressId: a.id }, at);
        return id;
      });
    },
    deleteAddress: async (userId: string, id: string): Promise<void> => {
      const isUsed = await unit.run(SYSTEM, (tx) => tx.regulars.uses(userId, { address: id }));
      if (isUsed) throw new Refused("invalid_request", { why: "regular" });
      await unit.run(own(userId), (tx) => tx.accounts.deleteAddress(userId, id));
    },

    // ---- Cards ----------------------------------------------------------------------------------

    /** Before somebody pays: the card fields show the cards they keep, and offer to keep a new one. */
    async openCardFields(
      userId: string,
      o: { readonly offerToKeep: boolean; readonly forApp?: boolean } = { offerToKeep: true },
    ): Promise<{ readonly browserSecret: string; readonly holder: string } | null> {
      // Paying works without it, so a silent payment company only costs the shortcut.
      return orWithout(async () => {
        const holder = await holderOf(userId);
        return { ...(await savedCards.openFields(holder, o)), holder };
      }, null);
    },
    /** A card for later, without buying anything now (Web 4.4, and "Use another" on 12.7). */
    async addCard(
      userId: string,
      o: { readonly key: string; readonly cardToken: string; readonly returnUrl: string },
    ): Promise<CardAdded> {
      return savedCards.add({ ...o, holder: await holderOf(userId) });
    },
    async cards(userId: string): Promise<readonly SavedCard[]> {
      const holder = await unit.look(SYSTEM, (tx) => tx.accounts.cardHolder(userId));
      return holder ? savedCards.list(holder) : [];
    },
    async removeCard(userId: string, card: string): Promise<void> {
      const holder = await unit.run(SYSTEM, async (tx) => {
        // It would only be noticed when the next one is charged.
        if (await tx.regulars.uses(userId, { card }))
          throw new Refused("invalid_request", { why: "regular" });
        return tx.accounts.cardHolder(userId);
      });
      if (!holder || !(await savedCards.remove(holder, card))) throw new NotFound("card");
    },

    // ---- Emails ---------------------------------------------------------------------------------

    emailTopics: (userId: string, email: string) =>
      unit.look(SYSTEM, (tx) => tx.accounts.emailTopics(userId, hashOf(email))),
    setEmailTopic: (userId: string, email: string, topic: EmailTopic, on: boolean): Promise<void> =>
      unit.run(SYSTEM, (tx) => tx.accounts.setEmailTopic(userId, hashOf(email), topic, on, clock.now())),
  };
}
