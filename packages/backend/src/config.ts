import type { PushSettings, WalletSettings } from "@eightblocks/adapters";
import { z } from "zod";

const text = z.string().min(1).optional();
const readJson = (said: string): unknown => {
  try {
    return JSON.parse(said);
  } catch {
    return null;
  }
};
const ServiceAccount = z.object({
  project_id: z.string().min(1),
  client_email: z.string().min(1),
  private_key: z.string().min(1),
});
/** The text of the JSON file that Google gives for an account of a program, in one line. */
const accountFile = z
  .string()
  .transform((said, context) => {
    const { success, data } = ServiceAccount.safeParse(readJson(said));
    if (success) return data;
    context.addIssue({ code: "custom", message: "take the whole text of the JSON file" });
    return z.NEVER;
  })
  .optional();

/** The SHA-256 of keys that sign our apps on Android, as Google Play shows it: "14:6D:E9:…". With a comma between two of them. */
const prints = z
  .string()
  .transform((said, context) => {
    const all = said
      .split(",")
      .map((print) => print.trim())
      .filter(Boolean);
    if (all.every((print) => /^([0-9A-F]{2}:){31}[0-9A-F]{2}$/i.test(print))) return all;
    context.addIssue({ code: "custom", message: "take the SHA-256 as Google Play shows it: 14:6D:E9:…" });
    return z.NEVER;
  })
  .optional();

export const Env = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  HOST: z.string().default("0.0.0.0"),
  PORT: z.coerce.number().int().min(1).max(65_535).default(4000),
  DATABASE_URL: z.string().min(1, "DATABASE_URL is required"),
  LOG_LEVEL: z.enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"]).default("info"),
  WEB_URL: z.url().default("http://localhost:3000"),
  FILES_URL: z.url().default("http://localhost:4000/files"),
  AUTH_SECRET: text,
  /** The website proves with it that it is the website, and then we believe it whose call it passes on. */
  WEB_KEY: text,
  /** The header in which the host says who calls, "fly-client-ip". Only one that nobody else can write. */
  CLIENT_ADDRESS_HEADER: text,
  /** "off" only for tests: a hundred browsers on one computer are not one person. */
  CALL_LIMITS: z.enum(["on", "off"]).default("on"),
  /** So long a list may show what the shops of a city sold a moment ago (decisions/0028). 0 reads it anew for every page. */
  KEEP_MENU_SECONDS: z.coerce.number().int().min(0).max(60).default(10),
  POSTAL_ADDRESS: text,
  /** Where somebody can say a concern instead of writing it, day and night: "+13125550190". */
  SUPPORT_PHONE: z
    .string()
    .regex(/^\+1\d{10}$/, "write it as +13125550190")
    .optional(),
  MAIL_FROM: z.string().default("Eight Blocks <hello@eightblocks.market>"),
  MAIL_REPLY_TO: z.string().default("help@eightblocks.market"),
  /** Invoices sent to "name of the shop"@this domain wait on the costs page. */
  MAIL_COSTS_DOMAIN: text,
  RESEND_API_KEY: text,
  /** Of the webhook "email.received". Without it, or without the domain, no letter comes in. */
  RESEND_WEBHOOK_SECRET: text,
  STRIPE_SECRET_KEY: text,
  STRIPE_PUBLISHABLE_KEY: text,
  STRIPE_WEBHOOK_SECRET: text,
  EASYPOST_API_KEY: text,
  EASYPOST_WEBHOOK_SECRET: text,
  R2_ACCOUNT_ID: text,
  R2_ACCESS_KEY_ID: text,
  R2_SECRET_ACCESS_KEY: text,
  R2_PUBLIC_BUCKET: z.string().default("eightblocks-public"),
  R2_PRIVATE_BUCKET: z.string().default("eightblocks-private"),
  ALARM_URL: text,
  ANTHROPIC_API_KEY: text,
  ANTHROPIC_MODEL: z.string().default("claude-haiku-5-5"),
  TWILIO_ACCOUNT_SID: text,
  TWILIO_AUTH_TOKEN: text,
  TWILIO_FROM: text,
  /** Our app at Square, through which a shop hands in what its register sold. For Shopify each shop makes a key of its own. */
  SQUARE_APP_ID: text,
  SQUARE_APP_SECRET: text,
  SQUARE_SANDBOX: z.enum(["yes", "no"]).default("no"),
  /** "yes" once Stripe lets us look at bank accounts (Financial Connections). */
  BANK_ACCOUNTS: z.enum(["yes", "no"]).default("no"),
  GOOGLE_CLIENT_ID: text,
  GOOGLE_CLIENT_SECRET: text,
  GOOGLE_APP_CLIENT_IDS: text,
  APPLE_CLIENT_ID: text,
  APPLE_TEAM_ID: text,
  APPLE_KEY_ID: text,
  /** The text of the .p8 file, its lines with \n between them. */
  APPLE_PRIVATE_KEY: text,
  APPLE_APP_ID: text,
  /** Of the app for customers, and of the one for roasteries. An Android phone names the key of the app where a passkey is used. */
  ANDROID_APP_KEYS: prints,
  ANDROID_ROASTER_APP_KEYS: prints,
  /**
   * Six digits for the people at Apple and Google who try our apps before they go out. The same ones stand in the forms there (docs/STORES.md).
   * Without them there is no made-up shop, and no address with a code that stays the same.
   */
  APP_REVIEW_CODE: z
    .string()
    .regex(/^\d{6}$/, "write six digits")
    .optional(),
  /** "yes" for versions of the app that a developer has put on a phone with a cable. Apple shows their notices from another house. */
  APPLE_PUSH_SANDBOX: z.enum(["yes", "no"]).default("no"),
  /** Cards for Apple Wallet: their name at Apple, our certificate with Apple's behind it, and the key that belongs to it. */
  APPLE_PASS_TYPE: text,
  APPLE_PASS_CERTIFICATE: text,
  APPLE_PASS_KEY: text,
  /** Cards for Google Wallet: our number there, and the file of the account that may make them. */
  GOOGLE_WALLET_ISSUER: text,
  GOOGLE_WALLET_KEY: accountFile,
  /** The text of the file of the service account, in one line. */
  FIREBASE_KEY: accountFile,
});

/** "Eight Blocks <hello@eightblocks.market>" → "eightblocks.market" */
const domainOf = (from: string): string => /@([^\s>]+)/.exec(from)?.[1]?.toLowerCase() ?? "example.com";

export interface Config {
  readonly env: "development" | "test" | "production";
  readonly host: string;
  readonly port: number;
  readonly databaseUrl: string;
  readonly logLevel: string;
  /** The website. Links in emails lead there. */
  readonly webUrl: string;
  /** Where pictures are. A key such as "coffees/ab12.jpg" follows. */
  readonly filesUrl: string;
  readonly authSecret: string;
  readonly webKey: string | null;
  readonly clientAddressHeader: string | null;
  readonly callLimits: boolean;
  readonly keepMenuSeconds: number;
  readonly postalAddress: string;
  readonly supportPhone: string;
  readonly mail: {
    readonly from: string;
    readonly replyTo: string;
    /** Null: nobody can send invoices by email, and no page shows an address. */
    readonly costsDomain: string | null;
  };
  readonly resend: string | null;
  readonly resendWebhook: string | null;
  readonly stripe: { readonly secret: string; readonly publishable: string; readonly webhook: string } | null;
  readonly easypost: { readonly key: string; readonly webhook: string } | null;
  readonly r2: {
    readonly accountId: string;
    readonly accessKeyId: string;
    readonly secretAccessKey: string;
    readonly publicBucket: string;
    readonly privateBucket: string;
  } | null;
  /** Where an alarm goes that has to wake one of us. */
  readonly alarmUrl: string | null;
  /** Reads labels and receipts. Without it the pages offer only typing. */
  readonly claude: { readonly key: string; readonly model: string } | null;
  /** Without it, nobody can prove a page with a call (Web 6.16). */
  readonly twilio: { readonly account: string; readonly token: string; readonly from: string } | null;
  /** Without it a shop brings the sales of its register as a file (Web 18.6). */
  readonly square: {
    readonly appId: string;
    readonly appSecret: string;
    readonly isSandbox: boolean;
  } | null;
  readonly bankAccounts: boolean;
  /** The people who try our apps for Apple and Google. null: there is no shop for them. */
  readonly appReview: {
    readonly code: string;
    readonly people: readonly { readonly email: string; readonly name: string }[];
  } | null;
  readonly google: {
    readonly clientId: string;
    readonly clientSecret: string;
    /** Our app has a name of its own at Google on each system. */
    readonly appIds: readonly string[];
  } | null;
  readonly apple: {
    readonly clientId: string;
    /** What our two apps are called at Apple. Empty: they are not there yet. */
    readonly appIds: readonly string[];
    readonly teamId: string;
    readonly keyId: string;
    readonly privateKey: string;
  } | null;
  /** The SHA-256 of the keys that sign our two apps on Android. Empty: they are not in the store yet. */
  readonly androidKeys: readonly string[];
  /** Without them our notices are only emails. */
  readonly push: PushSettings;
  /** Without them nobody sees a button for a wallet (App 5.10). */
  readonly wallets: WalletSettings;
}

const both = <A, B, T>(a: A | undefined, b: B | undefined, make: (a: A, b: B) => T): T | null =>
  a && b ? make(a, b) : null;

/** market.eightblocks.app, and the app for roasteries beside it: market.eightblocks.roasters. */
const appNames = (customer: string) => ({ customer, roaster: customer.replace(/\.[^.]+$/, ".roasters") });

/** Reads and checks environment variables once, at start-up. A bad value stops the process. An empty one is one that nobody has set. */
export function loadConfig(source: NodeJS.ProcessEnv = process.env): Config {
  const parsed = Env.safeParse(
    Object.fromEntries(Object.entries(source).filter(([, value]) => value !== "")),
  );
  if (!parsed.success) {
    const problems = parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ");
    throw new Error(`Invalid environment: ${problems}`);
  }
  const env = parsed.data;
  if (env.NODE_ENV === "production") {
    // The law wants our real postal address under every email that sells something, and a phone for concerns.
    const missing = (["AUTH_SECRET", "WEB_KEY", "POSTAL_ADDRESS", "SUPPORT_PHONE"] as const).filter(
      (name) => !env[name],
    );
    if (missing.length > 0) throw new Error(`Invalid environment: production needs ${missing.join(", ")}`);
  }
  return {
    env: env.NODE_ENV,
    host: env.HOST,
    port: env.PORT,
    databaseUrl: env.DATABASE_URL,
    logLevel: env.LOG_LEVEL,
    webUrl: env.WEB_URL.replace(/\/$/, ""),
    filesUrl: env.FILES_URL.replace(/\/$/, ""),
    authSecret: env.AUTH_SECRET ?? "only-for-development-and-tests-0123456789",
    webKey: env.WEB_KEY ?? null,
    clientAddressHeader: env.CLIENT_ADDRESS_HEADER?.toLowerCase() ?? null,
    callLimits: env.CALL_LIMITS === "on",
    keepMenuSeconds: env.KEEP_MENU_SECONDS,
    postalAddress: env.POSTAL_ADDRESS ?? "Eight Blocks LLC, PO Box 100, Chicago, IL 60647",
    supportPhone: env.SUPPORT_PHONE ?? "+13125550190",
    mail: {
      from: env.MAIL_FROM,
      replyTo: env.MAIL_REPLY_TO,
      costsDomain: both(env.MAIL_COSTS_DOMAIN, env.RESEND_WEBHOOK_SECRET, (domain) => domain),
    },
    appReview: env.APP_REVIEW_CODE
      ? {
          code: env.APP_REVIEW_CODE,
          people: [
            { email: `apple-review@${domainOf(env.MAIL_FROM)}`, name: "Alex Reviewer" },
            { email: `google-review@${domainOf(env.MAIL_FROM)}`, name: "Robin Reviewer" },
          ],
        }
      : null,
    resend: env.RESEND_API_KEY ?? null,
    resendWebhook: env.RESEND_WEBHOOK_SECRET ?? null,
    stripe:
      env.STRIPE_SECRET_KEY && env.STRIPE_PUBLISHABLE_KEY && env.STRIPE_WEBHOOK_SECRET
        ? {
            secret: env.STRIPE_SECRET_KEY,
            publishable: env.STRIPE_PUBLISHABLE_KEY,
            webhook: env.STRIPE_WEBHOOK_SECRET,
          }
        : null,
    easypost: both(env.EASYPOST_API_KEY, env.EASYPOST_WEBHOOK_SECRET, (key, webhook) => ({ key, webhook })),
    r2:
      env.R2_ACCOUNT_ID && env.R2_ACCESS_KEY_ID && env.R2_SECRET_ACCESS_KEY
        ? {
            accountId: env.R2_ACCOUNT_ID,
            accessKeyId: env.R2_ACCESS_KEY_ID,
            secretAccessKey: env.R2_SECRET_ACCESS_KEY,
            publicBucket: env.R2_PUBLIC_BUCKET,
            privateBucket: env.R2_PRIVATE_BUCKET,
          }
        : null,
    alarmUrl: env.ALARM_URL ?? null,
    claude: env.ANTHROPIC_API_KEY ? { key: env.ANTHROPIC_API_KEY, model: env.ANTHROPIC_MODEL } : null,
    twilio:
      env.TWILIO_ACCOUNT_SID && env.TWILIO_AUTH_TOKEN && env.TWILIO_FROM
        ? { account: env.TWILIO_ACCOUNT_SID, token: env.TWILIO_AUTH_TOKEN, from: env.TWILIO_FROM }
        : null,
    square: both(env.SQUARE_APP_ID, env.SQUARE_APP_SECRET, (appId, appSecret) => ({
      appId,
      appSecret,
      isSandbox: env.SQUARE_SANDBOX === "yes",
    })),
    bankAccounts: env.BANK_ACCOUNTS === "yes",
    google: both(env.GOOGLE_CLIENT_ID, env.GOOGLE_CLIENT_SECRET, (clientId, clientSecret) => ({
      clientId,
      clientSecret,
      appIds: (env.GOOGLE_APP_CLIENT_IDS ?? "")
        .split(",")
        .map((id) => id.trim())
        .filter(Boolean),
    })),
    apple:
      env.APPLE_CLIENT_ID && env.APPLE_TEAM_ID && env.APPLE_KEY_ID && env.APPLE_PRIVATE_KEY
        ? {
            clientId: env.APPLE_CLIENT_ID,
            appIds: env.APPLE_APP_ID ? Object.values(appNames(env.APPLE_APP_ID)) : [],
            teamId: env.APPLE_TEAM_ID,
            keyId: env.APPLE_KEY_ID,
            privateKey: env.APPLE_PRIVATE_KEY,
          }
        : null,
    androidKeys: [...(env.ANDROID_APP_KEYS ?? []), ...(env.ANDROID_ROASTER_APP_KEYS ?? [])],
    push: {
      apple:
        env.APPLE_APP_ID && env.APPLE_TEAM_ID && env.APPLE_KEY_ID && env.APPLE_PRIVATE_KEY
          ? {
              appIds: appNames(env.APPLE_APP_ID),
              teamId: env.APPLE_TEAM_ID,
              keyId: env.APPLE_KEY_ID,
              privateKey: env.APPLE_PRIVATE_KEY,
              isSandbox: env.APPLE_PUSH_SANDBOX === "yes",
            }
          : null,
      google: env.FIREBASE_KEY
        ? {
            projectId: env.FIREBASE_KEY.project_id,
            email: env.FIREBASE_KEY.client_email,
            privateKey: env.FIREBASE_KEY.private_key,
          }
        : null,
    },
    wallets: {
      apple:
        env.APPLE_PASS_TYPE && env.APPLE_PASS_CERTIFICATE && env.APPLE_PASS_KEY && env.APPLE_TEAM_ID
          ? {
              passType: env.APPLE_PASS_TYPE,
              teamId: env.APPLE_TEAM_ID,
              certificates: env.APPLE_PASS_CERTIFICATE,
              privateKey: env.APPLE_PASS_KEY,
            }
          : null,
      google: both(env.GOOGLE_WALLET_ISSUER, env.GOOGLE_WALLET_KEY, (issuer, account) => ({
        issuer,
        email: account.client_email,
        privateKey: account.private_key,
        webUrl: env.WEB_URL.replace(/\/$/, ""),
      })),
    },
  };
}
