import {
  type Clock,
  cents,
  type FileLine,
  gramsOf,
  HelperSilent,
  type KeyProblem,
  localTime,
  type PulledOrder,
  type SalesSystems,
  SignedOut,
  type StoreKeys,
  shareOut,
} from "@eightblocks/core";

// A shop makes an app of its own in its Shopify account and gives us the key of it (docs/decisions/0026). It lets us read the orders
// of this one store, and Shopify has to approve nobody for that.

/** https://shopify.dev/docs/api/admin-graphql, the newest version when this was written. Each one lives for a year. */
const VERSION = "2026-10";
const STORE = /^[a-z0-9][a-z0-9-]*\.myshopify\.com$/;
/** One question may cost 1,000 points there, and an order with its lines costs about 80. */
const AT_ONCE = 10;
/** So many answers in one go. A store with more goes on with the next message. */
const MOST_ANSWERS = 80;
const TEN_MINUTES = 600_000;

const MONEY = "{ shopMoney { amount } }";
const PEOPLE = "email customerAcceptsMarketing billingAddress { name }";
const orderQuery = (people: boolean) => `
  query Orders($after: String, $since: String!) {
    orders(first: ${AT_ONCE}, after: $after, query: $since, sortKey: UPDATED_AT) {
      pageInfo { hasNextPage endCursor }
      nodes {
        name createdAt updatedAt cancelledAt test displayFinancialStatus sourceName taxesIncluded
        subtotalPriceSet ${MONEY}
        currentSubtotalPriceSet ${MONEY}
        totalTaxSet ${MONEY}
        currentTotalTaxSet ${MONEY}
        currentShippingPriceSet ${MONEY}
        totalRefundedSet ${MONEY}
        totalRefundedShippingSet ${MONEY}
        shippingLine { title }
        ${people ? PEOPLE : ""}
        lineItems(first: 20) {
          pageInfo { hasNextPage }
          nodes {
            title variantTitle vendor quantity currentQuantity isGiftCard requiresShipping
            discountedUnitPriceAfterAllDiscountsSet ${MONEY}
          }
        }
      }
    }
  }`;

interface Money {
  readonly shopMoney: { readonly amount: string };
}
interface OrderLine {
  readonly title: string;
  readonly variantTitle: string | null;
  readonly vendor: string | null;
  readonly quantity: number;
  /** Without what came back or was taken off. */
  readonly currentQuantity: number;
  readonly isGiftCard: boolean;
  readonly requiresShipping: boolean;
  readonly discountedUnitPriceAfterAllDiscountsSet: Money;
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
  readonly subtotalPriceSet: Money | null;
  readonly currentSubtotalPriceSet: Money;
  readonly totalTaxSet: Money | null;
  readonly currentTotalTaxSet: Money | null;
  readonly currentShippingPriceSet: Money | null;
  readonly totalRefundedSet: Money | null;
  readonly totalRefundedShippingSet: Money | null;
  readonly shippingLine: { readonly title: string } | null;
  readonly email?: string | null;
  readonly customerAcceptsMarketing?: boolean;
  readonly billingAddress?: { readonly name: string | null } | null;
  readonly lineItems: {
    readonly pageInfo: { readonly hasNextPage: boolean };
    readonly nodes: readonly OrderLine[];
  };
}
interface Answer {
  readonly data?: {
    readonly orders: {
      readonly pageInfo: { readonly hasNextPage: boolean; readonly endCursor: string | null };
      readonly nodes: readonly ShopifyOrder[];
    } | null;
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
const unit = (l: OrderLine): number => centsOf(l.discountedUnitPriceAfterAllDiscountsSet);
const sumOf = (lines: readonly OrderLine[], count: "quantity" | "currentQuantity"): number =>
  lines.reduce((n, l) => n + unit(l) * l[count], 0);
/** They have no mark for it. A thing somebody sells under this name has a maker (community.shopify.dev/t/14425). */
const isTip = (l: OrderLine): boolean => !l.vendor && !l.requiresShipping && /^tips?$/i.test(l.title.trim());
const PAID = new Set(["PAID", "PARTIALLY_PAID", "PARTIALLY_REFUNDED", "REFUNDED"]);
const PICKS_UP = /pick\s?-?up|local|in[- ]store/i;

/** What stays of an order for the things in it: without tax, postage, tips and gift cards, and after everything that was given back. */
function leftOf(o: ShopifyOrder): number {
  const { nodes, pageInfo } = o.lineItems;
  const sold = nodes.filter((l) => !l.isGiftCard && !isTip(l));
  const whole = centsOf(o.currentSubtotalPriceSet);
  const taxNow = centsOf(o.currentTotalTaxSet);
  // A gift card is money for later, and nobody has sold coffee with it.
  const things =
    whole -
    sumOf(
      nodes.filter((l) => l.isGiftCard),
      "currentQuantity",
    );
  // The things cannot have brought more than what stands on them. What is over is tax or a tip. A price for each bag is rounded, so
  // a cent for each says nothing.
  const listed = sumOf(sold, "currentQuantity");
  const isMore = !pageInfo.hasNextPage && things > listed + sold.reduce((n, l) => n + l.currentQuantity, 0);
  const now = (isMore ? listed : things) - (o.taxesIncluded ? taxNow : 0);
  // Money back for a bag, the postage or the tax stands in their sums. Money back without a reason ("sorry, here are $5") does not.
  const back = (before: Money | null, after: number) => Math.max(0, centsOf(before) - after);
  const tips = nodes.filter(isTip);
  const known =
    back(o.subtotalPriceSet, whole) +
    centsOf(o.totalRefundedShippingSet) +
    (o.taxesIncluded ? 0 : back(o.totalTaxSet, taxNow)) +
    (sumOf(tips, "quantity") - sumOf(tips, "currentQuantity"));
  return Math.max(0, now - Math.max(0, centsOf(o.totalRefundedSet) - known));
}

/** One order in our words: without tax and postage, and with a refund taken off the money and not off the bags. */
export function pulledFrom(o: ShopifyOrder, timeZone: string): PulledOrder {
  const sold = o.lineItems.nodes.filter((l) => !l.isGiftCard && !isTip(l) && l.quantity > 0);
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
  const left = leftOf(o);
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
    freePostage: mailed && centsOf(o.currentShippingPriceSet) === 0,
    lines: lines.map((l, i) => ({ ...l, cents: cents(parts[i] ?? 0) })),
  };
}

/** Why they give nothing for this key. Their words: https://shopify.dev/docs/apps/build/authentication-authorization/client-credentials-grant */
const problemIn = (text: string): KeyProblem =>
  text.includes("shop_not_permitted")
    ? "other_account"
    : text.includes("app_not_installed")
      ? "not_installed"
      : "wrong_key";

/** Shopify, for reading the orders of one store with a key that its owner has made. */
export function makeShopify(
  clock: Clock,
  pause = (ms: number) => new Promise<void>((done) => setTimeout(done, ms)),
): SalesSystems["shopify"] {
  const post = async (url: string, o: Pick<RequestInit, "body" | "headers">): Promise<Response> => {
    let response: Response;
    try {
      response = await fetch(url, { method: "POST", signal: AbortSignal.timeout(20_000), ...o });
    } catch (error) {
      throw new HelperSilent("Shopify", { cause: error });
    }
    const { status } = response;
    // 402: the store has not paid Shopify, 423: it is locked. Both can end.
    if (status === 402 || status === 423 || status === 429 || status >= 500)
      throw new HelperSilent("Shopify");
    return response;
  };

  /** What the key of their app gives us for the next 24 hours. */
  const enter = async (store: string, id: string, secret: string): Promise<StoreKeys | KeyProblem> => {
    const response = await post(`https://${store}/admin/oauth/access_token`, {
      headers: { accept: "application/json" },
      body: new URLSearchParams({ grant_type: "client_credentials", client_id: id, client_secret: secret }),
    });
    if (response.status === 404) return "no_store";
    const text = await response.text();
    if (!response.ok) return problemIn(text);
    // A store that is no more answers with a page for people.
    if (!text.trimStart().startsWith("{")) return "no_store";
    const a = JSON.parse(text) as { access_token?: string; expires_in?: number; scope?: string };
    const may = (a.scope ?? "").split(/[\s,]+/);
    if (!a.access_token || !(may.includes("read_orders") || may.includes("write_orders")))
      return "may_not_read";
    return {
      access: a.access_token,
      accessUntil: new Date(clock.now().getTime() + (a.expires_in ?? 0) * 1000),
      refresh: `${id} ${secret}`,
      refreshUntil: null,
    };
  };

  const question = async (store: string, access: string, query: string, variables = {}): Promise<Answer> => {
    const response = await post(`https://${store}/admin/api/${VERSION}/graphql.json`, {
      headers: {
        accept: "application/json",
        "content-type": "application/json",
        "X-Shopify-Access-Token": access,
      },
      body: JSON.stringify({ query, variables }),
    });
    if ([401, 403, 404].includes(response.status)) throw new SignedOut("Shopify");
    return (await response.json()) as Answer;
  };
  const refused = (answer: Answer): string =>
    (answer.errors ?? []).map((e) => `${e.extensions?.code ?? ""} ${e.message}`.trim()).join("; ");

  return {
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

    async withKey({ store, id, secret, people }) {
      const keys = await enter(store, id, secret);
      if (typeof keys === "string") return keys;
      let answer: Answer;
      try {
        answer = await question(
          store,
          keys.access,
          `{ orders(first: 1) { nodes { name ${people ? PEOPLE : ""} } } }`,
        );
      } catch (error) {
        if (error instanceof SignedOut) return "may_not_read";
        throw error;
      }
      // Orders belong to a person, so they want one more yes for them, and another one for names and addresses:
      // https://shopify.dev/docs/apps/launch/protected-customer-data
      const why = refused(answer);
      if (people && answer.data?.orders && /not approved to use/i.test(why)) return "no_names";
      if (!answer.data?.orders) {
        if (/not approved|ACCESS_DENIED/i.test(why)) return "not_allowed";
        throw new Error(`Shopify refused the first order: ${why || "no reason"}`);
      }
      return keys;
    },

    async renewed(store, keys, atOnce = false) {
      const isGood =
        keys.accessUntil !== null && keys.accessUntil.getTime() - clock.now().getTime() > TEN_MINUTES;
      if (isGood && !atOnce) return null;
      const [id = "", secret = ""] = (keys.refresh ?? "").split(" ");
      const fresh = await enter(store, id, secret);
      if (typeof fresh === "string") throw new SignedOut(`Shopify: ${fresh}`);
      return fresh;
    },

    async orders({ externalId: store, access, since, timeZone, people }) {
      const began = clock.now();
      const orders: PulledOrder[] = [];
      let after: string | null = null;
      let withPeople = people;
      let reached = since;
      for (let n = 0; n < MOST_ANSWERS; n++) {
        const answer = await question(store, access, orderQuery(withPeople), {
          after,
          since: `updated_at:>='${since.toISOString()}'`,
        });
        const codes = (answer.errors ?? []).map((e) => e.extensions?.code);
        if (codes.includes("THROTTLED")) {
          const { cost } = answer.extensions ?? {};
          const missing = (cost?.requestedQueryCost ?? 1000) - (cost?.throttleStatus.currentlyAvailable ?? 0);
          const wait = Math.max(1, missing / (cost?.throttleStatus.restoreRate ?? 50));
          await pause(Math.min(20, wait) * 1000);
          continue;
        }
        const found = answer.data?.orders;
        if (!found) {
          // The owner has taken back the yes to names. The orders come without them.
          if (withPeople) {
            withPeople = false;
            continue;
          }
          throw new Error(`Shopify refused the orders: ${refused(answer) || "no reason"}`);
        }
        const { nodes, pageInfo } = found;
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

    // The app belongs to the shop, so we cannot take it out of there. We forget the key, and what it gave us ends within a day.
    close: async () => {},
  };
}
