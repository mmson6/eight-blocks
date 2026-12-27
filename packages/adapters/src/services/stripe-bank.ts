import {
  type BankFeed,
  type BankLine,
  type Clock,
  cents,
  localTime,
  plainDate,
  SignedOut,
} from "@eightblocks/core";
import Stripe from "stripe";
import { askStripe, type StripeSettings } from "./stripe";

const DAY = 86_400;

/** A bank writes most lines without an hour, which arrives as midnight in Greenwich. Then the date there is the date. */
export const dayOfLine = (at: number, timeZone: string) =>
  at % DAY === 0
    ? plainDate(new Date(at * 1000).toISOString().slice(0, 10))
    : localTime(new Date(at * 1000), timeZone).day;

/**
 * A bank account to look at, through Stripe Financial Connections (https://docs.stripe.com/financial-connections/transactions). It
 * can show lines and a balance, and nothing in it could ever move money. `null`: nobody has switched it on for us yet.
 */
export function makeStripeBank(
  settings: Pick<StripeSettings, "secret"> | null,
  clock: Clock,
  http?: Stripe.HttpClient,
): BankFeed {
  const stripe = new Stripe(settings?.secret ?? "sk_not_set_up", {
    maxNetworkRetries: 2,
    timeout: 20_000,
    telemetry: false,
    ...(http ? { httpClient: http } : {}),
  });
  const { sessions, accounts, transactions } = stripe.financialConnections;
  const alive = async (account: string) => {
    const a = await askStripe(() => accounts.retrieve(account));
    if (a.status !== "active") throw new SignedOut("bank");
    return a;
  };
  return {
    works: settings !== null,

    begin: ({ shopId, before }) =>
      askStripe(async () => {
        const known = before ? await accounts.retrieve(before) : null;
        const same = known?.account_holder?.customer;
        const holder =
          (typeof same === "string" ? same : same?.id) ??
          // A holder with a number and no name, for the bank alone, so it never meets the cards of a person.
          (
            await stripe.customers.create(
              { metadata: { bank_of_shop: shopId } },
              { idempotencyKey: `bank-of-${shopId}` },
            )
          ).id;
        const session = await sessions.create({
          account_holder: { type: "customer", customer: holder },
          permissions: ["transactions", "balances"],
          prefetch: ["transactions", "balances"],
          filters: { country: "US", account_subcategories: ["checking", "savings", "credit_card"] },
        });
        return { session: session.id, browserSecret: session.client_secret ?? "" };
      }),

    opened: (id) =>
      askStripe(async () => {
        const session = await sessions.retrieve(id, { expand: ["accounts"] });
        const picked = session.accounts.data.filter((a) => a.status === "active");
        // From now on Stripe asks the bank once a day by itself.
        for (const a of picked) await accounts.subscribe(a.id, { features: ["transactions"] });
        return picked.map((a) => ({
          id: a.id,
          name: [
            a.institution_name,
            a.display_name && a.display_name !== a.institution_name ? a.display_name : "",
            a.last4 ? `ending ${a.last4}` : "",
          ]
            .filter(Boolean)
            .join(", "),
        }));
      }),

    async lines({ account, since, timeZone }) {
      await alive(account);
      const lines: BankLine[] = [];
      const from = Math.floor(Date.parse(`${since}T00:00:00Z`) / 1000);
      await askStripe(async () => {
        const all = transactions.list({ account, transacted_at: { gte: from }, limit: 100 });
        for await (const t of all) {
          // What is only announced can still change or vanish.
          if (t.status !== "posted" || t.currency !== "usd") continue;
          lines.push({
            id: t.id,
            on: dayOfLine(t.transacted_at, timeZone),
            amount: t.amount,
            description: t.description,
          });
        }
      });
      return lines;
    },

    async balance(account) {
      const a = await alive(account);
      if (a.category === "credit") return cents(0);
      const now = Math.floor(clock.now().getTime() / 1000);
      const { balance, balance_refresh } = a;
      if (balance?.current && now - balance.as_of < 2 * DAY) return cents(balance.current.usd ?? 0);
      // The bank is asked, and the answer stands there the next time we come.
      if ((balance_refresh?.next_refresh_available_at ?? 0) <= now)
        await askStripe(() => accounts.refresh(account, { features: ["balance"] })).catch(() => undefined);
      return null;
    },

    close: async (account) => {
      await askStripe(() => accounts.disconnect(account));
    },
  };
}
