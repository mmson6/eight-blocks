import {
  type Clock,
  cents,
  type FileLine,
  gramsOf,
  HelperSilent,
  localTime,
  type PulledOrder,
  type SalesSystem,
  SignedOut,
  type StoreKeys,
} from "@hereabouts/core";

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
  readonly returns?: readonly { readonly return_line_items?: readonly Line[] }[];
  readonly fulfillments?: readonly { readonly type?: string }[];
  readonly total_service_charge_money?: Money;
}

const amount = (m: Money | undefined): number => m?.amount ?? 0;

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

/** One order of a register in our words. What was given back stands there as an order of its own. */
export function pulledFromSquare(o: SquareOrder, timeZone: string): PulledOrder[] {
  const when = localTime(new Date(o.closed_at ?? o.created_at), timeZone);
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
export function makeSquare(settings: SquareSettings | null, clock: Clock): SalesSystem {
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
      throw new Error(`Square refused ${path}: ${response.status} ${answer.errors?.[0]?.code ?? ""}`);
    return answer;
  };
  const keysFrom = async (
    wish: Readonly<Record<string, string>>,
  ): Promise<StoreKeys & { merchant: string }> => {
    const { appId, appSecret } = ours();
    const a = await call<{
      access_token: string;
      expires_at: string;
      merchant_id: string;
      refresh_token: string;
    }>("/oauth2/token", { body: { client_id: appId, client_secret: appSecret, ...wish } });
    return {
      access: a.access_token,
      accessUntil: new Date(a.expires_at),
      refresh: a.refresh_token,
      refreshUntil: null,
      merchant: a.merchant_id,
    };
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
    storeAt: () => null,

    askUrl({ state }) {
      // Where they send the owner back stands in the settings of our app there.
      const query = new URLSearchParams({ client_id: ours().appId, scope: SCOPES.join(" "), state });
      if (!ours().isSandbox) query.set("session", "false");
      return `${base}/oauth2/authorize?${query}`;
    },

    async opened(query) {
      if (!query.code || query.error) return null;
      const { merchant, ...keys } = await keysFrom({ grant_type: "authorization_code", code: query.code });
      const [first, ...more] = await places(keys.access);
      const name = first?.business_name ?? first?.name ?? "Square";
      return {
        externalId: merchant,
        name: more.length > 0 ? `${name}, ${more.length + 1} places` : name,
        keys,
      };
    },

    async renewed(_, keys) {
      if (keys.accessUntil && keys.accessUntil.getTime() - clock.now().getTime() > RENEW_BEFORE_MS)
        return null;
      if (!keys.refresh) throw new SignedOut("Square");
      const { merchant: _merchant, ...fresh } = await keysFrom({
        grant_type: "refresh_token",
        refresh_token: keys.refresh,
      });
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
                    state_filter: { states: ["COMPLETED", "CANCELED"] },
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
