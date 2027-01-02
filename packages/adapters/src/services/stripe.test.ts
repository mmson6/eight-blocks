import { cents, HelperSilent, type PaymentGateway } from "@eightblocks/core";
import Stripe from "stripe";
import { describe, expect, it } from "vitest";
import { makeStripePayments } from "./stripe";

// How a card is charged, with Stripe's own library and a small Stripe of ours behind it. It answers like theirs in what matters here: a
// key that comes twice gets the first answer, and a payment that is paid or over takes no other card.

interface Intent {
  id: string;
  object: "payment_intent";
  status: string;
  amount: number;
  metadata: Record<string, string>;
  client_secret: string;
  last_payment_error?: { code?: string; decline_code?: string };
}
type Card = "ct_good" | "ct_poor" | "ct_asks" | "ct_slow" | "pm_wallet";

function smallStripe() {
  const intents = new Map<string, Intent>();
  const answers = new Map<string, { status: number; body: unknown }>();
  const calls: string[] = [];
  /** So many calls find nobody at home. */
  let away = 0;

  const refuse = (status: number, error: Record<string, unknown>) => ({ status, body: { error } });
  const otherState = (i: Intent) =>
    refuse(400, {
      type: "invalid_request_error",
      code: "payment_intent_unexpected_state",
      message: `This PaymentIntent has a status of ${i.status}`,
    });

  function confirm(i: Intent, card: Card) {
    if (["succeeded", "canceled", "processing"].includes(i.status)) return otherState(i);
    if (card === "ct_poor") {
      i.status = "requires_payment_method";
      i.last_payment_error = { code: "card_declined", decline_code: "insufficient_funds" };
      return refuse(402, { type: "card_error", ...i.last_payment_error, payment_intent: { ...i } });
    }
    i.status = {
      ct_good: "succeeded",
      pm_wallet: "succeeded",
      ct_asks: "requires_action",
      ct_slow: "processing",
    }[card];
    return { status: 200, body: { ...i } };
  }
  function answer(method: string, path: string, body: URLSearchParams) {
    const [, , , id, what] = path.split("/");
    if (method === "POST" && !id) {
      if (body.get("payment_method") === "pm_gone")
        return refuse(404, {
          type: "invalid_request_error",
          code: "resource_missing",
          param: "payment_method",
          message: "No such PaymentMethod: 'pm_gone'",
        });
      const metadata = Object.fromEntries(
        [...body].flatMap(([k, v]) => {
          const name = /^metadata\[(\w+)\]$/.exec(k)?.[1];
          return name ? [[name, v]] : [];
        }),
      );
      const n = intents.size + 1;
      const made: Intent = {
        id: `pi_${n}`,
        object: "payment_intent",
        status: body.get("capture_method") === "manual" ? "requires_capture" : "requires_payment_method",
        amount: Number(body.get("amount")),
        metadata,
        client_secret: `pi_${n}_secret`,
      };
      intents.set(made.id, made);
      return { status: 200, body: { ...made } };
    }
    const intent = intents.get(id ?? "");
    if (!intent) return refuse(404, { type: "invalid_request_error", message: "No such payment_intent" });
    if (method === "GET") return { status: 200, body: { ...intent } };
    // Stripe refuses a word in the wrong place, so each has its own here, too.
    if (what === "confirm") {
      const card = [body.get("confirmation_token"), body.get("payment_method")] as const;
      return card[0]?.startsWith("ct_") || card[1]?.startsWith("pm_")
        ? confirm(intent, (card[0] ?? card[1]) as Card)
        : refuse(400, { type: "invalid_request_error", message: "No such card" });
    }
    if (what === "cancel") {
      if (["succeeded", "canceled", "processing"].includes(intent.status)) return otherState(intent);
      intent.status = "canceled";
      return { status: 200, body: { ...intent } };
    }
    if (["succeeded", "canceled", "processing"].includes(intent.status)) return otherState(intent);
    intent.amount = Number(body.get("amount"));
    return { status: 200, body: { ...intent } };
  }

  const http = Stripe.createFetchHttpClient(async (url: string | URL | Request, o?: RequestInit) => {
    const { pathname } = new URL(String(url));
    const method = o?.method ?? "GET";
    calls.push(`${method} ${pathname.replace("/v1/payment_intents", "")}`);
    // Whoever asks at the same time really does.
    await new Promise((done) => setTimeout(done, 1));
    if (away > 0) {
      away -= 1;
      throw new Error("connect ECONNREFUSED");
    }
    const key = new Headers(o?.headers).get("idempotency-key");
    const before = method === "POST" && key ? answers.get(key) : undefined;
    const now = before ?? answer(method, pathname, new URLSearchParams(String(o?.body ?? "")));
    if (method === "POST" && key) answers.set(key, now);
    return new Response(JSON.stringify(now.body), { status: now.status });
  });
  const gateway = makeStripePayments({ secret: "sk_test_1", publishable: "pk_test_1", webhook: "wh" }, http);
  return {
    gateway,
    calls,
    intents: () => [...intents.values()].map((i) => [i.id, i.status, i.amount]),
    isAway: (times: number) => {
      away = times;
    },
  };
}

let presses = 0;
/** Somebody presses "Pay" for the bag number seven. Each press of a page has a token and a key of its own. */
async function press(
  gateway: PaymentGateway,
  card: Card,
  o: { readonly amount?: number; readonly again?: string; readonly key?: string; readonly one?: string } = {},
) {
  const paymentId = await gateway.begin({
    one: o.one ?? "checkout:7",
    amount: cents(o.amount ?? 6650),
    currency: "USD",
    about: { checkoutId: "7" },
    description: "Blue Door Roasters",
    ...(o.again ? { again: o.again } : {}),
  });
  return gateway.charge(paymentId, {
    key: o.key ?? `press-${++presses}`,
    cardToken: card,
    returnUrl: "https://eightblocks.example/checkout",
  });
}

describe("charging a card at Stripe", () => {
  it("makes the payment first, and then tries the card", async () => {
    const { gateway, calls, intents } = smallStripe();
    expect(await press(gateway, "ct_good")).toMatchObject({
      paymentId: "pi_1",
      status: "paid",
      about: { checkoutId: "7" },
    });
    expect(calls).toEqual(["POST ", "POST /pi_1/confirm"]);
    expect(intents()).toEqual([["pi_1", "succeeded", 6650]]);
  });

  it("what a phone got from Apple Pay is charged like any card, and the card sheet can look what became of it", async () => {
    const { gateway, intents } = smallStripe();
    expect(await press(gateway, "pm_wallet")).toMatchObject({ status: "paid", browserSecret: "pi_1_secret" });
    expect(intents()).toEqual([["pi_1", "succeeded", 6650]]);
  });

  it("two windows with two cards in the same moment: one payment", async () => {
    const { gateway, intents } = smallStripe();
    const answers = await Promise.all([press(gateway, "ct_good"), press(gateway, "ct_good")]);
    expect(answers.map((a) => [a.paymentId, a.status])).toEqual([
      ["pi_1", "paid"],
      ["pi_1", "paid"],
    ]);
    expect(intents()).toEqual([["pi_1", "succeeded", 6650]]);
  });

  it("the same press twice is the same answer", async () => {
    const { gateway, intents } = smallStripe();
    const first = await press(gateway, "ct_poor", { key: "one-press" });
    expect(first).toEqual({
      paymentId: "pi_1",
      about: { checkoutId: "7" },
      status: "declined",
      declinedBecause: "not_enough",
    });
    expect(await press(gateway, "ct_poor", { key: "one-press" })).toEqual(first);
    expect(intents()).toHaveLength(1);
  });

  it("another card pays the same payment, also with another amount", async () => {
    const { gateway, intents } = smallStripe();
    const { paymentId: again } = await press(gateway, "ct_poor");
    expect(await press(gateway, "ct_good", { again, amount: 6950 })).toMatchObject({ status: "paid" });
    expect(intents()).toEqual([["pi_1", "succeeded", 6950]]);
  });

  it("was paid a moment ago, and the page does not know it yet: nobody is charged again", async () => {
    const { gateway, intents } = smallStripe();
    const { paymentId: again } = await press(gateway, "ct_good");
    expect(await press(gateway, "ct_good", { again })).toMatchObject({ paymentId: "pi_1", status: "paid" });
    const slow = await press(gateway, "ct_slow", { one: "bill:3" });
    expect(await press(gateway, "ct_good", { one: "bill:3", again: slow.paymentId })).toMatchObject({
      paymentId: slow.paymentId,
      status: "working",
    });
    expect(intents()).toHaveLength(2);
  });

  it("another payment takes the place of one that has ended", async () => {
    const { gateway, intents } = smallStripe();
    const { paymentId: again } = await press(gateway, "ct_asks");
    expect(await gateway.giveUp(again)).toBe("done");
    const answers = await Promise.all([
      press(gateway, "ct_good", { again }),
      press(gateway, "ct_good", { again }),
    ]);
    expect(answers.map((a) => [a.paymentId, a.status])).toEqual([
      ["pi_2", "paid"],
      ["pi_2", "paid"],
    ]);
    expect(intents()).toEqual([
      ["pi_1", "canceled", 6650],
      ["pi_2", "succeeded", 6650],
    ]);
  });

  it("no answer in the middle: the next press finds the same payment", async () => {
    const { gateway, intents, isAway } = smallStripe();
    // The library tries it three times by itself.
    isAway(3);
    await expect(press(gateway, "ct_good")).rejects.toThrow(HelperSilent);
    expect(await press(gateway, "ct_good")).toMatchObject({ paymentId: "pi_1", status: "paid" });
    expect(intents()).toHaveLength(1);
  });

  it("gives up what nobody finished, and says when that is not possible", async () => {
    const { gateway } = smallStripe();
    const pay = async (card: Card, one: string) => (await press(gateway, card, { one })).paymentId;
    expect(await gateway.giveUp(await pay("ct_asks", "a"))).toBe("done");
    expect(await gateway.giveUp("pi_1")).toBe("done");
    expect(await gateway.giveUp(await pay("ct_good", "b"))).toBe("was_paid");
    expect(await gateway.giveUp(await pay("ct_slow", "c"))).toBe("working");
  });
});

describe("news that never came", () => {
  it("a kept card that is gone over there is no answer of a bank", async () => {
    const { gateway } = smallStripe();
    const aside = (card: string) =>
      gateway.setAside({
        key: card,
        amount: cents(4813),
        currency: "USD",
        customer: "cus_1",
        card,
        about: { checkoutId: "7" },
        description: "Cedar & Sons, regular order",
      });
    expect(await aside("pm_good")).toMatchObject({ status: "set_aside" });
    expect(await aside("pm_gone")).toBeNull();
  });

  it("asks Stripe which of the last day did not get through to us", async () => {
    let asked = "";
    const http = Stripe.createFetchHttpClient(async (url: string | URL | Request) => {
      asked = String(url);
      const data = [{ id: "evt_1" }, { id: "evt_2" }];
      return new Response(JSON.stringify({ object: "list", data, has_more: false }), { status: 200 });
    });
    const settings = { secret: "sk_test_1", publishable: "pk_test_1", webhook: "wh" };
    const before = new Date("2027-04-15T14:00:00Z");
    expect(await makeStripePayments(settings, http).undelivered(before)).toBe(2);
    const { pathname, searchParams } = new URL(asked);
    expect(pathname).toBe("/v1/events");
    expect(Object.fromEntries(searchParams)).toEqual({
      delivery_success: "false",
      "created[gte]": String(before.getTime() / 1000 - 86_400),
      "created[lte]": String(before.getTime() / 1000),
      limit: "100",
    });
  });
});
