import { createHmac, timingSafeEqual } from "node:crypto";
import {
  type Clock,
  cents,
  type FileLine,
  gramsOf,
  HelperSilent,
  localTime,
  NotSigned,
  type PulledOrder,
  type SalesSystems,
  SignedOut,
  type StoreKeys,
  type StoreNews,
  shareOut,
} from "@hereabouts/core";

export interface ShopifySettings {
  /** Of our app in the Partner account. */
  readonly clientId: string;
  readonly clientSecret: string;
}

/** https://shopify.dev/docs/api/admin-graphql, the newest version when this was written. Each one lives for a year. */
const VERSION = "2026-10";
/** Orders of the last 60 days, and nothing that could change one. */
const SCOPE = "read_orders";
const STORE = /^[a-z0-9][a-z0-9-]*\.myshopify\.com$/;
/** One question may cost 1,000 points there, and an order with its lines costs about 70. */
const AT_ONCE = 12;
/** So many answers in one go. A store with more goes on with the next message. */
const MOST_ANSWERS = 80;
const TEN_MINUTES = 600_000;

const MONEY = "{ shopMoney { amount } }";
const orderQuery = (people: boolean) => `
  query Orders($after: String, $since: String!) {
    orders(first: ${AT_ONCE}, after: $after, query: $since, sortKey: UPDATED_AT) {
      pageInfo { hasNextPage endCursor }
      nodes {
        name createdAt updatedAt cancelledAt test displayFinancialStatus sourceName taxesIncluded
        currentSubtotalPriceSet ${MONEY}
        currentTotalTaxSet ${MONEY}
        totalRefundedSet ${MONEY}
        totalShippingPriceSet ${MONEY}
        shippingLine { title }
        ${people ? "email customerAcceptsMarketing billingAddress { name }" : ""}
        lineItems(first: 20) {
          nodes {
            title variantTitle quantity currentQuantity isGiftCard requiresShipping
            discountedUnitPriceAfterAllDiscountsSet ${MONEY}
          }
        }
      }
    }
  }`;

interface Money {
  readonly shopMoney: { readonly amount: string };
}
export interface ShopifyOrder {
  readonly name: string;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly cancelledAt: string | null;
  readonly test: boolean;
  readonly displayFinancialStatus: string | null;
  readonly sourceName: string | null;
  readonly taxesIncluded: boolean;
  readonly currentSubtotalPriceSet: Money;
  readonly currentTotalTaxSet: Money | null;
  readonly totalRefundedSet: Money | null;
  readonly totalShippingPriceSet: Money | null;
  readonly shippingLine: { readonly title: string } | null;
  readonly email?: string | null;
  readonly customerAcceptsMarketing?: boolean;
  readonly billingAddress?: { readonly name: string | null } | null;
  readonly lineItems: {
    readonly nodes: readonly {
      readonly title: string;
      readonly variantTitle: string | null;
      readonly quantity: number;
      readonly currentQuantity: number;
      readonly isGiftCard: boolean;
      readonly requiresShipping: boolean;
      readonly discountedUnitPriceAfterAllDiscountsSet: Money;
    }[];
  };
}
interface Answer {
  readonly data?: {
    readonly orders: {
      readonly pageInfo: { readonly hasNextPage: boolean; readonly endCursor: string | null };
      readonly nodes: readonly ShopifyOrder[];
    };
  } | null;
  readonly errors?: readonly { readonly message: string; readonly extensions?: { readonly code?: string } }[];
  readonly extensions?: {
    readonly cost?: {
      readonly requestedQueryCost: number;
      readonly throttleStatus: { readonly currentlyAvailable: number; readonly restoreRate: number };
    };
  };
}

const centsOf = (m: Money | null | undefined): number => Math.round(Number(m?.shopMoney.amount ?? 0) * 100);
const PAID = new Set(["PAID", "PARTIALLY_PAID", "PARTIALLY_REFUNDED", "REFUNDED"]);
const PICKS_UP = /pick\s?-?up|local|in[- ]store/i;

/** One order in our words: without tax and postage, and with a refund taken off the money and not off the bags. */
export function pulledFrom(o: ShopifyOrder, timeZone: string): PulledOrder {
  const unit = (l: ShopifyOrder["lineItems"]["nodes"][number]) =>
    centsOf(l.discountedUnitPriceAfterAllDiscountsSet);
  const sold = o.lineItems.nodes.filter((l) => !l.isGiftCard && l.quantity > 0);
  const lines = sold.map((l): FileLine => {
    const variant = l.variantTitle && !/^default title$/i.test(l.variantTitle) ? l.variantTitle : "";
    return {
      // Written as in their file, so what the owner has said about a name there counts here.
      name: [l.title.trim(), variant.trim()].filter((x) => x !== "").join(" - "),
      grams: gramsOf(variant) ?? gramsOf(l.title),
      category: "",
      quantity: l.quantity,
      cents: cents(unit(l) * l.quantity),
    };
  });
  const listed = lines.reduce((n, l) => n + l.cents, 0);
  // A gift card is money for later, and nobody has sold coffee with it.
  const cards = o.lineItems.nodes
    .filter((l) => l.isGiftCard)
    .reduce((n, l) => n + unit(l) * l.currentQuantity, 0);
  const tax = o.taxesIncluded ? centsOf(o.currentTotalTaxSet) : 0;
  const now = Math.max(0, centsOf(o.currentSubtotalPriceSet) - tax - cards);
  // Money back for a bag lowers the subtotal. Money back without one ("sorry, here are $5") does not, and is taken off here. A price
  // for each bag is rounded, so a cent for each says nothing.
  const isBack = listed - now > lines.reduce((n, l) => n + l.quantity, 0);
  const left = isBack ? now : Math.max(0, now - centsOf(o.totalRefundedSet));
  const parts =
    left === listed || listed === 0
      ? lines.map((l) => l.cents)
      : shareOut(
          cents(left),
          lines.map((l) => l.cents),
        );
  const when = localTime(new Date(o.createdAt), timeZone);
  const mailed =
    sold.some((l) => l.requiresShipping) && o.shippingLine !== null && !PICKS_UP.test(o.shippingLine.title);
  const email = o.email?.trim().toLowerCase() ?? "";
  return {
    // The number the owner knows. It stands in a file from there, too, so an order never counts twice.
    id: o.name,
    on: when.day,
    minutes: when.minutes,
    place: o.sourceName === "pos" ? "counter" : "website",
    isGone:
      o.test || o.cancelledAt !== null || lines.length === 0 || !PAID.has(o.displayFinancialStatus ?? "PAID"),
    email: /^\S+@\S+\.\S+$/.test(email) ? email : null,
    person: o.billingAddress?.name?.trim().slice(0, 120) || null,
    mayWrite: o.customerAcceptsMarketing === true,
    mailed,
    freePostage: mailed && centsOf(o.totalShippingPriceSet) === 0,
    lines: lines.map((l, i) => ({ ...l, cents: cents(parts[i] ?? 0) })),
  };
}

/** Did Shopify write this address? The hash covers everything in it but itself. */
export function isFromShopify(query: Readonly<Record<string, string>>, secret: string): boolean {
  const { hmac = "", ...rest } = query;
  const text = Object.entries(rest)
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([k, v]) => `${k}=${v}`)
    .join("&");
  const [given, right] = [Buffer.from(hmac, "hex"), createHmac("sha256", secret).update(text).digest()];
  return given.length === right.length && timingSafeEqual(given, right);
}

/** Shopify, for reading the orders of one store. `null`: nobody has given us an app there yet. */
export function makeShopify(
  settings: ShopifySettings | null,
  clock: Clock,
  pause = (ms: number) => new Promise<void>((done) => setTimeout(done, ms)),
): SalesSystems["shopify"] {
  const ours = () => {
    if (!settings) throw new Error("Shopify is not set up");
    return { client_id: settings.clientId, client_secret: settings.clientSecret };
  };
  const post = async (url: string, body: unknown, headers: Readonly<Record<string, string>> = {}) => {
    let response: Response;
    try {
      response = await fetch(url, {
        method: "POST",
        signal: AbortSignal.timeout(20_000),
        headers: { "content-type": "application/json", accept: "application/json", ...headers },
        body: JSON.stringify(body),
      });
    } catch (error) {
      throw new HelperSilent("Shopify", { cause: error });
    }
    if (response.status === 401 || response.status === 403) throw new SignedOut("Shopify");
    // 402: the store has not paid Shopify, 423: it is locked. Both can end.
    if (
      response.status === 402 ||
      response.status === 423 ||
      response.status === 429 ||
      response.status >= 500
    )
      throw new HelperSilent("Shopify");
    return response;
  };
  const keysFrom = async (
    store: string,
    wish: Readonly<Record<string, string>>,
  ): Promise<StoreKeys | null> => {
    const response = await post(`https://${store}/admin/oauth/access_token`, { ...ours(), ...wish });
    if (!response.ok) return null;
    const a = (await response.json()) as {
      access_token?: string;
      expires_in?: number;
      refresh_token?: string;
      refresh_token_expires_in?: number;
      scope?: string;
    };
    if (!a.access_token || !(a.scope ?? "").split(",").includes(SCOPE)) return null;
    const after = (seconds: number | undefined) =>
      seconds ? new Date(clock.now().getTime() + seconds * 1000) : null;
    return {
      access: a.access_token,
      accessUntil: after(a.expires_in),
      refresh: a.refresh_token ?? null,
      refreshUntil: after(a.refresh_token_expires_in),
    };
  };

  return {
    works: settings !== null,

    storeAt(typed) {
      const text = typed
        .trim()
        .toLowerCase()
        .replace(/^https?:\/\//, "");
      // admin.shopify.com/store/blue-door is the page on which they work all day.
      const name = /^admin\.shopify\.com\/store\/([a-z0-9-]+)/.exec(text)?.[1] ?? text.split("/")[0] ?? "";
      const store = name.endsWith(".myshopify.com") || name.includes(".") ? name : `${name}.myshopify.com`;
      return STORE.test(store) ? store : null;
    },

    askUrl({ store, state, backTo }) {
      const query = new URLSearchParams({
        client_id: ours().client_id,
        scope: SCOPE,
        redirect_uri: backTo,
        state,
      });
      return `https://${store}/admin/oauth/authorize?${query}`;
    },

    async opened(query) {
      const { shop = "", code } = query;
      if (!code || !STORE.test(shop) || !isFromShopify(query, ours().client_secret)) return null;
      const keys = await keysFrom(shop, { code, expiring: "1" });
      return keys && { externalId: shop, name: shop, keys };
    },

    async renewed(store, keys) {
      if (keys.accessUntil === null || keys.accessUntil.getTime() - clock.now().getTime() > TEN_MINUTES)
        return null;
      if (!keys.refresh) throw new SignedOut("Shopify");
      const fresh = await keysFrom(store, { grant_type: "refresh_token", refresh_token: keys.refresh });
      if (!fresh) throw new SignedOut("Shopify");
      return fresh;
    },

    async orders({ externalId: store, access, since, timeZone, people }) {
      const began = clock.now();
      const orders: PulledOrder[] = [];
      let after: string | null = null;
      let withPeople = people;
      let reached = since;
      for (let n = 0; n < MOST_ANSWERS; n++) {
        const response = await post(
          `https://${store}/admin/api/${VERSION}/graphql.json`,
          {
            query: orderQuery(withPeople),
            variables: { after, since: `updated_at:>='${since.toISOString()}'` },
          },
          { "X-Shopify-Access-Token": access },
        );
        const answer = (await response.json()) as Answer;
        const codes = (answer.errors ?? []).map((e) => e.extensions?.code);
        if (codes.includes("THROTTLED")) {
          const { cost } = answer.extensions ?? {};
          const missing = (cost?.requestedQueryCost ?? 1000) - (cost?.throttleStatus.currentlyAvailable ?? 0);
          const wait = Math.max(1, missing / (cost?.throttleStatus.restoreRate ?? 50));
          await pause(Math.min(20, wait) * 1000);
          continue;
        }
        if (codes.includes("ACCESS_DENIED") && withPeople) {
          // Shopify has not let us see names and addresses yet. The orders come without them.
          withPeople = false;
          continue;
        }
        if (!answer.data) throw new Error(`Shopify refused the orders: ${codes.join(", ") || "no reason"}`);
        const { nodes, pageInfo } = answer.data.orders;
        orders.push(...nodes.map((o) => pulledFrom(o, timeZone)));
        if (!pageInfo.hasNextPage || !pageInfo.endCursor) return { orders, until: began, more: false };
        after = pageInfo.endCursor;
        const last = nodes.at(-1);
        if (last) reached = new Date(last.updatedAt);
      }
      // Nothing at all came, only "not now": then the next hour is soon enough.
      if (reached === since) throw new HelperSilent("Shopify");
      return { orders, until: reached, more: true };
    },

    // https://shopify.dev/docs/apps/build/compliance/privacy-law-compliance
    readNews(body, topic, signature) {
      const right = createHmac("sha256", ours().client_secret).update(body).digest();
      const given = Buffer.from(signature, "base64");
      if (given.length !== right.length || !timingSafeEqual(given, right)) throw new NotSigned("Shopify");
      const { shop_domain: store = "", customer } = JSON.parse(body) as {
        shop_domain?: string;
        customer?: { email?: string | null };
      };
      if (topic === "shop/redact") return { kind: "forget_store", store };
      const kind = { "customers/data_request": "asks", "customers/redact": "forget" }[topic];
      const email = customer?.email?.trim().toLowerCase();
      return kind && email ? ({ kind, store, email } as StoreNews) : null;
    },

    // An app cannot take itself out of a store. Its owner does that in Shopify, and our key runs out within the hour.
    close: async () => {},
  };
}
