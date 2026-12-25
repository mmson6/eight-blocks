import { z } from "zod";

const text = z.string().min(1).optional();

const Env = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  HOST: z.string().default("0.0.0.0"),
  PORT: z.coerce.number().int().min(1).max(65_535).default(4000),
  DATABASE_URL: z.string().min(1, "DATABASE_URL is required"),
  LOG_LEVEL: z.enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"]).default("info"),
  WEB_URL: z.url().default("http://localhost:3000"),
  FILES_URL: z.url().default("http://localhost:4000/files"),
  AUTH_SECRET: text,
  POSTAL_ADDRESS: text,
  MAIL_FROM: z.string().default("Hereabouts <hello@hereabouts.coffee>"),
  MAIL_REPLY_TO: z.string().default("help@hereabouts.coffee"),
  RESEND_API_KEY: text,
  STRIPE_SECRET_KEY: text,
  STRIPE_PUBLISHABLE_KEY: text,
  STRIPE_WEBHOOK_SECRET: text,
  EASYPOST_API_KEY: text,
  EASYPOST_WEBHOOK_SECRET: text,
  GOOGLE_CLIENT_ID: text,
  GOOGLE_CLIENT_SECRET: text,
  APPLE_CLIENT_ID: text,
  APPLE_CLIENT_SECRET: text,
});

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
  readonly postalAddress: string;
  readonly mail: { readonly from: string; readonly replyTo: string };
  readonly resend: string | null;
  readonly stripe: { readonly secret: string; readonly publishable: string; readonly webhook: string } | null;
  readonly easypost: { readonly key: string; readonly webhook: string } | null;
  readonly google: { readonly clientId: string; readonly clientSecret: string } | null;
  readonly apple: { readonly clientId: string; readonly clientSecret: string } | null;
}

const both = <T>(
  a: string | undefined,
  b: string | undefined,
  make: (a: string, b: string) => T,
): T | null => (a && b ? make(a, b) : null);

/** Reads and checks environment variables once, at start-up. A bad value stops the process. */
export function loadConfig(source: NodeJS.ProcessEnv = process.env): Config {
  const parsed = Env.safeParse(source);
  if (!parsed.success) {
    const problems = parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ");
    throw new Error(`Invalid environment: ${problems}`);
  }
  const env = parsed.data;
  const oauth = (clientId: string, clientSecret: string) => ({ clientId, clientSecret });
  if (env.NODE_ENV === "production" && !env.AUTH_SECRET) {
    throw new Error("Invalid environment: AUTH_SECRET is required in production");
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
    postalAddress: env.POSTAL_ADDRESS ?? "Hereabouts LLC, PO Box 100, Chicago, IL 60647",
    mail: { from: env.MAIL_FROM, replyTo: env.MAIL_REPLY_TO },
    resend: env.RESEND_API_KEY ?? null,
    stripe:
      env.STRIPE_SECRET_KEY && env.STRIPE_PUBLISHABLE_KEY && env.STRIPE_WEBHOOK_SECRET
        ? {
            secret: env.STRIPE_SECRET_KEY,
            publishable: env.STRIPE_PUBLISHABLE_KEY,
            webhook: env.STRIPE_WEBHOOK_SECRET,
          }
        : null,
    easypost: both(env.EASYPOST_API_KEY, env.EASYPOST_WEBHOOK_SECRET, (key, webhook) => ({ key, webhook })),
    google: both(env.GOOGLE_CLIENT_ID, env.GOOGLE_CLIENT_SECRET, oauth),
    apple: both(env.APPLE_CLIENT_ID, env.APPLE_CLIENT_SECRET, oauth),
  };
}
