import {
  type Clock,
  cents,
  type FileLine,
  gramsOf,
  HelperSilent,
  localTime,
  type PulledOrder,
  type SalesSystems,
  SignedOut,
  type StoreKeys,
} from "@eightblocks/core";

export interface SquareSettings {
  readonly appId: string;
  readonly appSecret: string;
  readonly isSandbox: boolean;
}

/** https://developer.squareup.com/docs/build-basics/versioning-overview, the newest one when this was written. */
const VERSION = "2026-12-16";
const SCOPES = ["ORDERS_READ", "MERCHANT_PROFILE_READ"];
/** "Your application should automatically renew OAuth access tokens every 7 days or less." They live for 30. */
const RENEW_BEFORE_MS = 23 * 86_400_000;
const LOCATIONS_AT_ONCE = 10;
const AT_ONCE = 500;
const MOST_ANSWERS = 40;

interface Money {
  readonly amount?: number;
}
interface Line {
  readonly name?: string;
  readonly variation_name?: string;
  readonly quantity: string;
  readonly item_type?: string;
  readonly total_money?: Money;
  readonly total_tax_money?: Money;
}
export interface SquareOrder {
  readonly id: string;
  readonly state?: string;
  readonly created_at: string;
  readonly updated_at: string;
  readonly closed_at?: string;
  readonly source?: { readonly name?: string };
  readonly line_items?: readonly Line[];
  /** What it was paid with. */
  readonly tenders?: readonly { readonly created_at?: string }[];
  readonly net_amount_due_money?: Money;
  readonly returns?: readonly { readonly return_line_items?: readonly Line[] }[];
  readonly fulfillments?: readonly { readonly type?: string }[];
  readonly total_service_charge_money?: Money;
}

const amount = (m: Money | undefined): number => m?.amount ?? 0;
/** They have understood us, and said no. */
class Refused extends Error {}

function linesOf(lines: readonly Line[], sign: 1 | -1): FileLine[] {
  return lines.flatMap((l): FileLine[] => {
    // A gift card is money for later. What it buys counts on the day somebody pays with it.
    if (l.item_type === "GIFT_CARD") return [];
    const variant =
      l.variation_name && !/^(regular|default)$/i.test(l.variation_name.trim())
        ? l.variation_name.trim()
        : "";
    const name = [l.name?.trim() || "Custom amount", variant].filter((x) => x !== "").join(", ");
    const quantity = Math.max(1, Math.round(Number(l.quantity) || 1));
    return [
      {
        name,
        grams: gramsOf(variant) ?? gramsOf(l.name ?? ""),
        category: "",
        quantity: sign * quantity,
        cents: cents(sign * (amount(l.total_money) - amount(l.total_tax_money))),
      },
    ];
  });
}

/**
 * Square closes an order when it is paid and packed. Some shops never say that they have packed it, so a paid one counts at once
 * (developer.squareup.com/docs/orders-api/pay-for-orders). A bill to a café is no sale over the counter: its owner has it under wholesale.
 */
const isSale = (o: SquareOrder): boolean =>
  !/^invoice/i.test(o.source?.name ?? "") &&
  (o.state !== "OPEN" || (Boolean(o.tenders?.length) && o.net_amount_due_money?.amount === 0));

/** One order of a register in our words. What was given back stands there as an order of its own. */
export function pulledFromSquare(o: SquareOrder, timeZone: string): PulledOrder[] {
  if (!isSale(o)) return [];
  // The day on which it was paid, as in their own reports. Packing it later moves nothing.
  const paidAt = o.tenders?.[0]?.created_at ?? o.closed_at ?? o.created_at;
  const when = localTime(new Date(paidAt), timeZone);
  const place = /online|web/i.test(o.source?.name ?? "") ? ("website" as const) : ("counter" as const);
  const isMailed = o.fulfillments?.some((f) => f.type === "SHIPMENT") ?? false;
  const base = {
    on: when.day,
    minutes: when.minutes,
    place,
    isGone: o.state === "CANCELED",
    email: null,
    person: null,
    mayWrite: false,
    mailed: isMailed,
    freePostage: isMailed && amount(o.total_service_charge_money) === 0,
  };
  const sold = linesOf(o.line_items ?? [], 1);
  const back = linesOf(
    (o.returns ?? []).flatMap((r) => r.return_line_items ?? []),
    -1,
  );
  return [
    ...(sold.length > 0 ? [{ ...base, id: o.id, lines: sold }] : []),
    ...(back.length > 0
      ? [{ ...base, id: `${o.id} refund`, mailed: false, freePostage: false, lines: back }]
      : []),
  ];
}

/** Square, for reading what the register has sold. `null`: nobody has given us an app there yet. */
export function makeSquare(settings: SquareSettings | null, clock: Clock): SalesSystems["square"] {
  const base = settings?.isSandbox ? "https://connect.squareupsandbox.com" : "https://connect.squareup.com";
  const ours = () => {
    if (!settings) throw new Error("Square is not set up");
    return settings;
  };
  const call = async <T>(path: string, o: { readonly key?: string; readonly body?: unknown }): Promise<T> => {
    let response: Response;
    try {
      response = await fetch(`${base}${path}`, {
        method: o.body === undefined ? "GET" : "POST",
        signal: AbortSignal.timeout(20_000),
        headers: {
          "Square-Version": VERSION,
          "content-type": "application/json",
          ...(o.key ? { authorization: o.key } : {}),
        },
        ...(o.body === undefined ? {} : { body: JSON.stringify(o.body) }),
      });
    } catch (error) {
      throw new HelperSilent("Square", { cause: error });
    }
    if (response.status === 401 || response.status === 403) throw new SignedOut("Square");
    if (response.status === 429 || response.status >= 500) throw new HelperSilent("Square");
    const answer = (await response.json()) as T & { errors?: readonly { readonly code: string }[] };
    if (!response.ok)
      throw new Refused(`Square refused ${path}: ${response.status} ${answer.errors?.[0]?.code ?? ""}`);
    return answer;
  };
  /** Null: they do not take it. A code is good for five minutes, and a key until the owner takes it back. */
  const keysFrom = async (
    wish: Readonly<Record<string, string>>,
  ): Promise<(StoreKeys & { merchant: string }) | null> => {
    const { appId, appSecret } = ours();
    const a = await call<{
      access_token: string;
      expires_at: string;
      merchant_id: string;
      refresh_token: string;
    }>("/oauth2/token", { body: { client_id: appId, client_secret: appSecret, ...wish } }).catch(
      (error: unknown) => {
        if (error instanceof SignedOut || error instanceof Refused) return null;
        throw error;
      },
    );
    return (
      a && {
        access: a.access_token,
        accessUntil: new Date(a.expires_at),
        refresh: a.refresh_token,
        refreshUntil: null,
        merchant: a.merchant_id,
      }
    );
  };
  const places = async (access: string) =>
    (
      (
        await call<{
          locations?: readonly { id: string; name?: string; business_name?: string; status?: string }[];
        }>("/v2/locations", { key: `Bearer ${access}` })
      ).locations ?? []
    ).filter((l) => l.status !== "INACTIVE");

  return {
    works: settings !== null,

    askUrl(state) {
      // Where they send the owner back stands in the settings of our app there.
      const query = new URLSearchParams({ client_id: ours().appId, scope: SCOPES.join(" "), state });
      if (!ours().isSandbox) query.set("session", "false");
      return `${base}/oauth2/authorize?${query}`;
    },

    async opened(query) {
      if (!query.code || query.error) return null;
      const opened = await keysFrom({ grant_type: "authorization_code", code: query.code });
      if (!opened) return null;
      const { merchant, ...keys } = opened;
      const [first, ...more] = await places(keys.access);
      const name = first?.business_name ?? first?.name ?? "Square";
      return {
        externalId: merchant,
        name: more.length > 0 ? `${name}, ${more.length + 1} places` : name,
        keys,
      };
    },

    async renewed(_, keys, atOnce = false) {
      const isGood =
        keys.accessUntil !== null && keys.accessUntil.getTime() - clock.now().getTime() > RENEW_BEFORE_MS;
      if (isGood && !atOnce) return null;
      if (!keys.refresh) throw new SignedOut("Square");
      const renewed = await keysFrom({ grant_type: "refresh_token", refresh_token: keys.refresh });
      if (!renewed) throw new SignedOut("Square");
      const { merchant: _merchant, ...fresh } = renewed;
      return fresh;
    },

    async orders({ access, since, timeZone }) {
      const orders: PulledOrder[] = [];
      let until = clock.now();
      let more = false;
      const ids = (await places(access)).map((l) => l.id);
      for (let i = 0; i < ids.length; i += LOCATIONS_AT_ONCE) {
        let cursor: string | undefined;
        for (let n = 0; ; n++) {
          const answer: { orders?: readonly SquareOrder[]; cursor?: string } = await call(
            "/v2/orders/search",
            {
              key: `Bearer ${access}`,
              body: {
                location_ids: ids.slice(i, i + LOCATIONS_AT_ONCE),
                limit: AT_ONCE,
                ...(cursor ? { cursor } : {}),
                query: {
                  filter: {
                    date_time_filter: { updated_at: { start_at: since.toISOString() } },
                    state_filter: { states: ["OPEN", "COMPLETED", "CANCELED"] },
                  },
                  sort: { sort_field: "UPDATED_AT", sort_order: "ASC" },
                },
              },
            },
          );
          orders.push(...(answer.orders ?? []).flatMap((o) => pulledFromSquare(o, timeZone)));
          cursor = answer.cursor;
          if (!cursor) break;
          const last = answer.orders?.at(-1);
          if (n >= MOST_ANSWERS - 1 && last) {
            // The rest comes with the next message. The slowest of their places says from where.
            const reached = new Date(last.updated_at);
            if (reached < until) until = reached;
            more = true;
            break;
          }
        }
      }
      return { orders, until, more };
    },

    async close(_, keys) {
      const { appId, appSecret } = ours();
      await call("/oauth2/revoke", {
        key: `Client ${appSecret}`,
        body: { client_id: appId, access_token: keys.access },
      });
    },
  };
}
