import { passkey } from "@better-auth/passkey";
import { CODE_MINUTES, CODE_TRIES } from "@eightblocks/core";
import { type BetterAuthPlugin, betterAuth } from "better-auth";
import { APIError, createAuthEndpoint, createAuthMiddleware, getSessionFromCtx } from "better-auth/api";
import { setSessionCookie } from "better-auth/cookies";
import { emailOTP } from "better-auth/plugins/email-otp";
import { PostgresDialect } from "kysely";
import { LONGEST_MS, openPool } from "../postgres/pool";
import { androidOrigin } from "./android-origin";
import { APPLE, type AppleKey, appleSecrets } from "./apple-secret";

/** Somebody with an account, as far as a request shows it. */
export interface SignedIn {
  readonly userId: string;
  readonly email: string;
  readonly name: string;
  readonly sessionId: string;
  /** They used a passkey, Apple or Google, or typed a code a moment ago. */
  readonly signedInAt: Date;
  /** When this session was proven with a passkey. Our own pages ask for it (Web 10.18). */
  readonly withPasskeyAt: Date | null;
}

export interface SignIn {
  /** Everything under /v1/auth: codes, Google, Apple, passkeys, signing out. */
  handle(request: Request): Promise<Response>;
  /** Who sends this request, or null. */
  whoIs(headers: Headers): Promise<SignedIn | null>;
  close(): Promise<void>;
}

export interface SignInSettings {
  readonly databaseUrl: string;
  /** The website. Cookies belong to it, and it passes /v1 on to the API. */
  readonly webUrl: string;
  readonly secret: string;
  readonly google?:
    | { readonly clientId: string; readonly clientSecret: string; readonly appIds?: readonly string[] }
    | undefined;
  readonly apple?: AppleKey | undefined;
  /** The SHA-256 of the keys that sign our apps on Android. Passkeys are used in them, too. */
  readonly androidKeys?: readonly string[];
  /** What time it is for our own rules. The library goes by the clock of the machine. */
  readonly now: () => Date;
  /** So many times more room has this address on the network, because a whole shop is behind it. */
  readonly roomOf?: (address: string) => number;
  /** Only for tests, for example a helper that signs people in without an email. */
  readonly plugins?: readonly BetterAuthPlugin[];
}

export interface SignInEvents {
  /** False: too many codes for this address in this hour. The answer is the same with and without an account. */
  mayAskForCode(email: string): Promise<boolean>;
  /**
   * Six numbers for this address. The answer to the person is the same whether an account exists or not. `new_email`:
   * somebody in their account wants to use this address from now on.
   */
  sendCode(to: string, code: string, why: "sign_in" | "new_email"): Promise<void>;
  /** The people who try our apps for Apple and Google cannot read our emails, so their code stays the same. null: everybody else. */
  codeThatStays(email: string): string | null;
  /** The inbox that our button to a shop went to, while it works (Web 6.20). null: it opens nothing. */
  whoseButton(link: string): Promise<{ readonly email: string; readonly name: string } | null>;
  /** A tablet or a phone that belongs to a shop, with the word it has made up itself (roasters 12.2). null: nobody has let it in. */
  whoseDevice(id: string, secret: string): Promise<{ readonly userId: string } | null>;
  /** A link from one of our apps into the website. It works once. null: used, or too late. */
  whoseLink(word: string): Promise<{
    readonly userId: string;
    readonly path: string;
    readonly endsAt: Date | null;
    /** The page ends with the sign-in of the app from which it was opened. */
    hang(pageSessionId: string): Promise<void>;
  } | null>;
  /** They typed the code that went to the new address (Web 4.3). */
  emailChanged(o: { readonly userId: string; readonly from: string; readonly to: string }): Promise<void>;
  /** The first sign-in with this address. It is confirmed, so orders made with it belong to this person. */
  joined(person: { readonly userId: string; readonly email: string }): Promise<void>;
  /**
   * May they add or remove a passkey in this session? One of us, who has one already, has to prove it first. Otherwise
   * whoever reads a mailbox could make a key of their own.
   */
  mayChangePasskeys(o: {
    readonly userId: string;
    readonly email: string;
    readonly isProven: boolean;
  }): Promise<boolean>;
  /** `name`: what the page or the app has called this one, like "iPhone". */
  passkeyAdded(o: { readonly userId: string; readonly email: string; readonly name: string }): Promise<void>;
  /** Somebody signed in. A device we do not know gets a mail (Web 5.25). */
  signedIn(o: { readonly userId: string; readonly userAgent: string; readonly at: Date }): Promise<void>;
}

const MINUTE = 60;
const DAY = 86_400;
/** Whoever has done one of these held the key in their hand, and showed the device a finger, a face or its code. */
const PROVEN = ["/passkey/verify-authentication", "/passkey/verify-registration"];
const CHANGES_PASSKEYS = [
  "/passkey/generate-register-options",
  "/passkey/verify-registration",
  "/passkey/delete-passkey",
];

const BUTTON = "/sign-in/button";
/** What our pages and apps use of the library. It has forty more, for passwords and names of any length, and they stay closed. */
const OPEN =
  /^\/(sign-in\/(email-otp|social|button|device)|sign-out|link-social|callback\/\w+|open\/[^/]+|email-otp\/(send-verification-otp|request-email-change|change-email)|passkey\/(generate-register-options|verify-registration|generate-authenticate-options|verify-authentication|list-user-passkeys|delete-passkey))$/;

/**
 * The button in our email to somebody whose shop we typed in. It went to one inbox, so it proves that address as well as a
 * code would. It is only for somebody new: whoever has an account signs in as always, because their orders hang on it.
 */
const signInByButton = (whose: SignInEvents["whoseButton"]) =>
  ({
    id: "sign-in-by-button",
    endpoints: {
      signInByButton: createAuthEndpoint(BUTTON, { method: "POST" }, async (context) => {
        const { internalAdapter } = context.context;
        const person = await whose(String((context.body as { link?: unknown } | undefined)?.link ?? ""));
        if (!person) throw new APIError("BAD_REQUEST", { code: "CODE_ENDED" });
        if (await internalAdapter.findUserByEmail(person.email)) {
          throw new APIError("CONFLICT", { code: "HAS_ACCOUNT" });
        }
        const user = await internalAdapter.createUser(
          { email: person.email, name: person.name, emailVerified: true },
          { method: "button" },
        );
        const session = await internalAdapter.createSession(user.id);
        await setSessionCookie(context, { session, user });
        return context.json({ success: true });
      }),
    },
  }) satisfies BetterAuthPlugin;

const DEVICE = "/sign-in/device";
/** It belongs to the shop, and nobody can type a code on it. So it stays until somebody signs it out from another phone. */
const DEVICE_DAYS = 3650;
/** The longest life of a cookie. The app keeps its own, and asks for a new one with its word long before (`api/device.ts`). */
const COOKIE_DAYS = 400;

const signInAsDevice = (whose: SignInEvents["whoseDevice"]) =>
  ({
    id: "sign-in-as-device",
    endpoints: {
      signInAsDevice: createAuthEndpoint(DEVICE, { method: "POST" }, async (context) => {
        const { internalAdapter } = context.context;
        const said = (context.body ?? {}) as { id?: unknown; secret?: unknown };
        const device = await whose(String(said.id ?? ""), String(said.secret ?? ""));
        const user = device && (await internalAdapter.findUserById(device.userId));
        if (!user) throw new APIError("BAD_REQUEST", { code: "CODE_ENDED" });
        const expiresAt = new Date(Date.now() + DEVICE_DAYS * DAY * 1000);
        const session = await internalAdapter.createSession(user.id, false, { expiresAt }, true);
        await setSessionCookie(context, { session, user }, false, { maxAge: COOKIE_DAYS * DAY });
        return context.json({ success: true });
      }),
    },
  }) satisfies BetterAuthPlugin;

const LINK = "/open/:word";
/** Longer than a day nobody works on a page that an app has opened. */
const PAGE_HOURS = 12;

/** A page of the website inside one of our apps (roasters 8.9). The address is opened by the browser, so it answers with the page itself. */
const signInByLink = (whose: SignInEvents["whoseLink"]) =>
  ({
    id: "sign-in-by-link",
    endpoints: {
      signInByLink: createAuthEndpoint(LINK, { method: "GET" }, async (context) => {
        const { internalAdapter } = context.context;
        const link = await whose(String((context.params as { word?: unknown } | undefined)?.word ?? ""));
        const user = link && (await internalAdapter.findUserById(link.userId));
        if (!link || !user) throw context.redirect("/signin?error=CODE_ENDED");
        const latest = Date.now() + PAGE_HOURS * 3_600_000;
        const expiresAt = new Date(Math.min(latest, link.endsAt?.getTime() ?? latest));
        const session = await internalAdapter.createSession(user.id, true, { expiresAt }, true);
        await link.hang(session.id);
        await setSessionCookie(context, { session, user }, true);
        throw context.redirect(link.path);
      }),
    },
  }) satisfies BetterAuthPlugin;

/**
 * Signing in with a code by email, Google, Apple or a passkey (docs/FLOWS.md, situations 3 and 4). There are no
 * passwords. The library keeps its own tables and reaches them with its own connections.
 */
export function makeSignIn(settings: SignInSettings, events: SignInEvents) {
  const pool = openPool({
    url: settings.databaseUrl,
    connections: 4,
    longestMs: LONGEST_MS.page,
    onIdleError: (error) => console.error("[sign-in] idle connection error:", error.message),
  });
  const site = new URL(settings.webUrl);
  const secure = site.protocol === "https:";
  const times = { createdAt: "created_at", updatedAt: "updated_at" } as const;
  const appleSecret = settings.apple ? appleSecrets(settings.apple, () => new Date()) : null;
  /** A whole shop is one address to us: its customers, its team and its tablets. */
  const inOneShop = (rule: { readonly window: number; readonly max: number }) => (request: Request) => ({
    window: rule.window,
    max: rule.max * (settings.roomOf?.(request.headers.get("x-forwarded-for") ?? "") ?? 1),
  });

  const auth = betterAuth({
    appName: "Eight Blocks",
    baseURL: settings.webUrl,
    basePath: "/v1/auth",
    secret: settings.secret,
    // Apple sends people back with a form of its own.
    trustedOrigins: [settings.webUrl, ...(appleSecret ? [APPLE] : [])],
    // They came back without what we gave them, for example because the browser forgot it: they begin again.
    onAPIError: { errorURL: `${settings.webUrl}/signin` },
    telemetry: { enabled: false },
    logger: { level: "error" },
    database: { dialect: new PostgresDialect({ pool }), type: "postgres" },
    advanced: {
      cookiePrefix: "eb",
      // The library leaves this out when it runs in a test, and then no test would notice that a page of somebody else can press.
      disableOriginCheck: false,
      useSecureCookies: secure,
      database: { validateSchema: false },
      ipAddress: { ipAddressHeaders: ["x-forwarded-for"] },
    },
    user: {
      modelName: "auth_user",
      fields: { emailVerified: "email_verified", ...times },
      // An account of a company or a school at Apple can name an address that nobody has confirmed. It would open the orders of its owner.
      validateUserInfo: ({ user, source }) =>
        source.method === "oauth" && !user.emailVerified ? { error: "email_not_confirmed" } : undefined,
    },
    session: {
      modelName: "auth_session",
      fields: {
        userId: "user_id",
        expiresAt: "expires_at",
        ipAddress: "ip_address",
        userAgent: "user_agent",
        ...times,
      },
      expiresIn: 90 * DAY,
      updateAge: DAY,
      additionalFields: {
        withPasskeyAt: { type: "date", required: false, input: false, fieldName: "with_passkey_at" },
      },
    },
    account: {
      modelName: "auth_account",
      fields: {
        accountId: "account_id",
        providerId: "provider_id",
        userId: "user_id",
        accessToken: "access_token",
        refreshToken: "refresh_token",
        idToken: "id_token",
        accessTokenExpiresAt: "access_token_expires_at",
        refreshTokenExpiresAt: "refresh_token_expires_at",
        ...times,
      },
      // Only a confirmed address comes in (`validateUserInfo`), so it is the same person as the one with the code. No provider is "trusted": with that
      // word the library would take an address that nobody has confirmed.
      // Whoever is signed in may also connect one with another address ("Connect" in the account).
      accountLinking: {
        enabled: true,
        allowDifferentEmails: true,
      },
    },
    verification: { modelName: "auth_verification", fields: { expiresAt: "expires_at", ...times } },
    rateLimit: {
      enabled: true,
      storage: "database",
      modelName: "auth_rate_limit",
      fields: { lastRequest: "last_request" },
      window: MINUTE,
      max: 60,
      customRules: {
        "/email-otp/send-verification-otp": inOneShop({ window: 60 * MINUTE, max: 20 }),
        "/sign-in/email-otp": inOneShop({ window: 10 * MINUTE, max: 30 }),
        [BUTTON]: { window: 10 * MINUTE, max: 30 },
        "/email-otp/request-email-change": { window: 60 * MINUTE, max: 5 },
        "/email-otp/change-email": { window: 10 * MINUTE, max: 30 },
      },
    },
    socialProviders: {
      // The first name is the one of the website. A letter to our app is a letter to us, too.
      ...(settings.google
        ? {
            google: {
              clientId: [settings.google.clientId, ...(settings.google.appIds ?? [])],
              clientSecret: settings.google.clientSecret,
            },
          }
        : {}),
      ...(settings.apple && appleSecret
        ? {
            apple: {
              clientId: settings.apple.clientId,
              audience: [settings.apple.clientId, ...(settings.apple.appIds ?? [])],
              // Asked for each time it is needed.
              get clientSecret() {
                return appleSecret();
              },
            },
          }
        : {}),
    },
    plugins: [
      emailOTP({
        otpLength: 6,
        expiresIn: CODE_MINUTES * MINUTE,
        allowedAttempts: CODE_TRIES,
        storeOTP: "hashed",
        // undefined: numbers that nobody can guess, as always.
        generateOTP: ({ email, type }) =>
          (type === "sign-in" ? events.codeThatStays(email) : null) ?? undefined,
        sendVerificationOTP: ({ email, otp, type }) =>
          events.sendCode(email, otp, type === "change-email" ? "new_email" : "sign_in"),
        changeEmail: { enabled: true },
      }),
      passkey({
        rpID: site.hostname,
        rpName: "Eight Blocks",
        origin: [site.origin, ...(settings.androidKeys ?? []).map(androidOrigin)],
        // A key alone is one step. With the finger, the face or the code of the device it is two.
        authenticatorSelection: { residentKey: "preferred", userVerification: "required" },
        schema: {
          passkey: {
            modelName: "auth_passkey",
            fields: {
              publicKey: "public_key",
              userId: "user_id",
              credentialID: "credential_id",
              deviceType: "device_type",
              backedUp: "backed_up",
              createdAt: "created_at",
            },
          },
        },
      }),
      signInByButton(events.whoseButton),
      signInAsDevice(events.whoseDevice),
      signInByLink(events.whoseLink),
      ...(settings.plugins ?? []),
    ],
    hooks: {
      before: createAuthMiddleware(async (context) => {
        if (CHANGES_PASSKEYS.includes(context.path)) {
          const at = await getSessionFromCtx(context);
          const isProven = Boolean((at?.session as { withPasskeyAt?: unknown } | undefined)?.withPasskeyAt);
          const who = at && { userId: at.user.id, email: at.user.email };
          if (who && !(await events.mayChangePasskeys({ ...who, isProven })))
            throw new APIError("FORBIDDEN", { code: "PROVE_IT_FIRST" });
          return;
        }
        if (context.path !== "/email-otp/send-verification-otp") return;
        const email = String((context.body as { email?: unknown } | undefined)?.email ?? "").toLowerCase();
        if (!(await events.mayAskForCode(email))) throw new APIError("TOO_MANY_REQUESTS");
      }),
      after: createAuthMiddleware(async (context) => {
        if (context.path !== "/passkey/verify-registration" || context.context.returned instanceof APIError)
          return;
        const at = await getSessionFromCtx(context);
        const name = String((context.body as { name?: unknown } | undefined)?.name ?? "");
        if (at) await events.passkeyAdded({ userId: at.user.id, email: at.user.email, name });
      }),
    },
    databaseHooks: {
      user: {
        create: {
          after: async (user, context) => {
            // Somebody who came for their shop hears nothing about a first order.
            if (user.emailVerified && context?.path !== BUTTON)
              await events.joined({ userId: user.id, email: user.email });
          },
        },
        update: {
          after: async (user, context) => {
            // The session still knows the person as they were a moment ago.
            const before = context?.context.session?.user;
            if (before && before.id === user.id && before.email !== user.email)
              await events.emailChanged({ userId: user.id, from: before.email, to: user.email });
          },
        },
      },
      session: {
        create: {
          before: async (session, context) =>
            context && PROVEN.includes(context.path)
              ? { data: { ...session, withPasskeyAt: settings.now() } }
              : undefined,
          after: async (session, context) => {
            // A page that our own app has opened is no new device.
            if (context?.path === LINK) return;
            await events.signedIn({
              userId: session.userId,
              userAgent: session.userAgent ?? "",
              at: session.createdAt,
            });
          },
        },
      },
    },
  });

  const signIn: SignIn = {
    handle: async (request) =>
      OPEN.test(new URL(request.url).pathname.replace(/^\/v1\/auth/, ""))
        ? auth.handler(request)
        : Response.json({ code: "NOT_FOUND" }, { status: 404 }),
    async whoIs(headers) {
      const found = await auth.api.getSession({ headers });
      if (!found) return null;
      return {
        userId: found.user.id,
        email: found.user.email,
        name: found.user.name,
        sessionId: found.session.id,
        signedInAt: found.session.createdAt,
        withPasskeyAt: (found.session as { withPasskeyAt?: Date | null }).withPasskeyAt ?? null,
      };
    },
    close: () => pool.end(),
  };
  return Object.assign(signIn, { auth });
}
