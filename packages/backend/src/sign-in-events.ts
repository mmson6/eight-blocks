import { type Database, type SignInEvents, withLook } from "@eightblocks/adapters";
import type {
  Clock,
  DevicesOfShops,
  EmailSender,
  makeMe,
  makeOurStaff,
  makePreparedShops,
  Tx,
  UnitOfWork,
} from "@eightblocks/core";
import { isDevice, type makeSampleShop, type makeWebLinks } from "@eightblocks/core";
import { newEmailCode, render, signInCode } from "@eightblocks/emails";
import type { Config } from "./config";
import { type Limits, SIGN_IN_CODES } from "./limits";

/** "Chrome on a Mac" out of what a browser says about itself. Enough for a person to know their own device. Our app says `EightBlocks/1.4.2`. */
export function deviceName(userAgent: string): string {
  const app = /^EightBlocks\/(\d+\.\d+)/.exec(userAgent)?.[1];
  const browser = app
    ? `Our app ${app}`
    : /Edg\//.test(userAgent)
      ? "Edge"
      : /Firefox\//.test(userAgent)
        ? "Firefox"
        : /Chrome\//.test(userAgent)
          ? "Chrome"
          : /Safari\//.test(userAgent)
            ? "Safari"
            : "A browser";
  const on = /iPhone/.test(userAgent)
    ? "iPhone"
    : /iPad/.test(userAgent)
      ? "iPad"
      : /Android/.test(userAgent)
        ? "an Android phone"
        : /Mac OS X/.test(userAgent)
          ? "a Mac"
          : /Windows/.test(userAgent)
            ? "Windows"
            : /Linux/.test(userAgent)
              ? "Linux"
              : null;
  return on ? `${browser} on ${on}` : browser;
}

export interface SignInEventDeps {
  readonly config: Config;
  readonly mailbox: EmailSender;
  readonly database: Database;
  readonly clock: Clock;
  readonly unit: UnitOfWork<Tx>;
  readonly bringGuestOrders: (person: { readonly userId: string; readonly email: string }) => Promise<void>;
  readonly me: Pick<ReturnType<typeof makeMe>, "emailChanged">;
  readonly limits: Limits;
  readonly ourStaff: Pick<ReturnType<typeof makeOurStaff>, "mayChangePasskeys" | "passkeyAdded">;
  readonly preparedShops: Pick<ReturnType<typeof makePreparedShops>, "whoseButton">;
  readonly shopDevices: Pick<DevicesOfShops, "signsIn">;
  readonly webLinks: Pick<ReturnType<typeof makeWebLinks>, "take" | "hang">;
  readonly sampleShop: Pick<ReturnType<typeof makeSampleShop>, "isReviewer" | "signedIn">;
}

/** What follows from signing in. The code goes out at once, because somebody waits for it. */
export function makeSignInEvents(deps: SignInEventDeps): SignInEvents {
  const { config, mailbox, database, unit } = deps;
  const system = { kind: "system" } as const;
  return {
    // Whoever asks from however many places: one inbox gets so many codes and no more.
    mayAskForCode: (email) =>
      config.callLimits ? deps.limits.allows("sign_in_code", email, SIGN_IN_CODES) : Promise.resolve(true),

    codeThatStays: (email) => (deps.sampleShop.isReviewer(email) ? (config.appReview?.code ?? null) : null),

    async sendCode(to, code, why) {
      const mail = why === "new_email" ? newEmailCode(code) : signInCode(code);
      const look = { webUrl: config.webUrl, postalAddress: config.postalAddress };
      await mailbox.send(
        {
          to,
          subject: mail.subject,
          template: why === "new_email" ? "new_email_code" : "sign_in_code",
          replyTo: config.mail.replyTo,
          ...render(mail, look),
        },
        `code:${to}:${code}`,
      );
    },

    whoseButton: (link) => deps.preparedShops.whoseButton(link),
    whoseDevice: (id, secret) => deps.shopDevices.signsIn(id, secret),
    whoseLink: async (word) => {
      const link = await deps.webLinks.take(word);
      return link && { ...link, hang: (page: string) => deps.webLinks.hang(page, link.sessionId) };
    },
    emailChanged: (o) => deps.me.emailChanged(o),
    mayChangePasskeys: (o) => deps.ourStaff.mayChangePasskeys(o),
    async passkeyAdded({ userId, email, name }) {
      await deps.ourStaff.passkeyAdded(userId, email);
      const at = deps.clock.now().toISOString();
      await unit.run(system, (tx) =>
        tx.outbox.add({
          kind: "email",
          email: "passkey_added",
          about: { userId, name: name.slice(0, 60), at },
        }),
      );
    },

    async joined({ userId }) {
      await unit.run(system, (tx) => tx.outbox.add({ kind: "email", email: "welcome", about: { userId } }));
    },

    /** The address is confirmed by now. A device we have not seen gets a mail, but not the very first one. */
    async signedIn({ userId, userAgent, at }) {
      // A tablet of a shop has no inbox. Its owner has said yes to it a moment ago.
      if (isDevice(userId)) return;
      const { email, others } = await withLook(database, system, async (trx) => {
        const user = await trx
          .selectFrom("auth_user")
          .select("email")
          .where("id", "=", userId)
          .executeTakeFirstOrThrow();
        const sessions = await trx
          .selectFrom("auth_session")
          .select("user_agent")
          .where("user_id", "=", userId)
          .where("created_at", "<", at)
          .execute();
        return { email: user.email, others: sessions.map((s) => deviceName(s.user_agent ?? "")) };
      });
      await deps.bringGuestOrders({ userId, email });
      await deps.sampleShop.signedIn(email);
      const device = deviceName(userAgent);
      if (others.length > 0 && !others.includes(device)) {
        await unit.run(system, (tx) =>
          tx.outbox.add({
            kind: "email",
            email: "new_sign_in",
            about: { userId, device, at: deps.clock.now().toISOString() },
          }),
        );
      }
    },
  };
}
