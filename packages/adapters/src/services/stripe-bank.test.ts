import { plainDate } from "@eightblocks/core";
import { FakeClock } from "@eightblocks/core/testing";
import Stripe from "stripe";
import { describe, expect, it } from "vitest";
import { dayOfLine, makeStripeBank } from "./stripe-bank";

const NOW = "2027-04-15T14:12:00Z";
const CHICAGO = "America/Chicago";
const seconds = (at: string) => Date.parse(at) / 1000;

/** Stripe's own library, talking to answers of ours. */
function bank(by: (o: { method: string; path: string; body: URLSearchParams }) => unknown) {
  const calls: { method: string; path: string; body: URLSearchParams }[] = [];
  const http = Stripe.createFetchHttpClient(async (url: string | URL | Request, o?: RequestInit) => {
    const { pathname, search } = new URL(String(url));
    const call = {
      method: o?.method ?? "GET",
      path: pathname,
      body: new URLSearchParams(o?.method === "GET" ? search : String(o?.body ?? "")),
    };
    calls.push(call);
    return new Response(JSON.stringify(by(call)), { status: 200 });
  });
  return { calls, feed: makeStripeBank({ secret: "sk_test_1" }, new FakeClock(NOW), http) };
}
const account = (o: Record<string, unknown> = {}) => ({
  id: "fca_1",
  object: "financial_connections.account",
  status: "active",
  category: "cash",
  institution_name: "First Bank",
  display_name: "Business Checking",
  last4: "4412",
  account_holder: { type: "customer", customer: "cus_9" },
  balance: { as_of: seconds("2027-04-15T09:00:00Z"), current: { usd: 1_840_050 } },
  balance_refresh: null,
  ...o,
});

describe("the day of a line", () => {
  it("midnight in Greenwich is a day without an hour, and everything else has one", () => {
    expect(dayOfLine(seconds("2027-04-12T00:00:00Z"), CHICAGO)).toBe("2027-04-12");
    expect(dayOfLine(seconds("2027-04-13T02:30:00Z"), CHICAGO)).toBe("2027-04-12");
  });
});

describe("the account of a shop at its bank", () => {
  it("is shown in a window of the bank, for looking only", async () => {
    const { feed, calls } = bank(({ path }) =>
      path === "/v1/customers" ? { id: "cus_1" } : { id: "fcsess_1", client_secret: "secret_1" },
    );
    expect(await feed.begin({ shopId: "shop-1", before: null })).toEqual({
      session: "fcsess_1",
      browserSecret: "secret_1",
    });
    expect(calls.map((c) => c.path)).toEqual(["/v1/customers", "/v1/financial_connections/sessions"]);
    expect(Object.fromEntries(calls[0]?.body ?? [])).toEqual({ "metadata[bank_of_shop]": "shop-1" });
    const asked = [...(calls[1]?.body ?? [])].filter(([k]) => k.startsWith("permissions"));
    expect(asked.map(([, v]) => v)).toEqual(["transactions", "balances"]);
  });
  it("the second time belongs to the same holder", async () => {
    const { feed, calls } = bank(({ path }) =>
      path.endsWith("/fca_1") ? account() : { id: "fcsess_2", client_secret: "s" },
    );
    await feed.begin({ shopId: "shop-1", before: "fca_1" });
    expect(calls.map((c) => c.path)).toEqual([
      "/v1/financial_connections/accounts/fca_1",
      "/v1/financial_connections/sessions",
    ]);
    expect(calls[1]?.body.get("account_holder[customer]")).toBe("cus_9");
  });
  it("has a name that its owner knows, and is asked every day from now on", async () => {
    const { feed, calls } = bank(({ path }) =>
      path.endsWith("/subscribe")
        ? account()
        : {
            id: "fcsess_1",
            accounts: { data: [account(), account({ id: "fca_2", status: "inactive" })] },
          },
    );
    expect(await feed.opened("fcsess_1")).toEqual([
      { id: "fca_1", name: "First Bank, Business Checking, ending 4412" },
    ]);
    expect(calls[1]).toMatchObject({ path: "/v1/financial_connections/accounts/fca_1/subscribe" });
    expect(calls[1]?.body.get("features[0]")).toBe("transactions");
  });

  it("shows what is booked, and not what is only announced", async () => {
    const line = (id: string, o: Record<string, unknown> = {}) => ({
      id,
      account: "fca_1",
      amount: -4500,
      currency: "usd",
      description: "ROYAL COFFEE INC",
      status: "posted",
      transacted_at: seconds("2027-04-12T00:00:00Z"),
      ...o,
    });
    const { feed, calls } = bank(({ path, body }) => {
      if (path.endsWith("/fca_1")) return account();
      return body.get("starting_after")
        ? { object: "list", has_more: false, data: [line("t3", { amount: 120_00 })] }
        : { object: "list", has_more: true, data: [line("t1"), line("t2", { status: "pending" })] };
    });
    const got = await feed.lines({ account: "fca_1", since: plainDate("2027-04-05"), timeZone: CHICAGO });
    expect(got).toEqual([
      { id: "t1", on: "2027-04-12", amount: -4500, description: "ROYAL COFFEE INC" },
      { id: "t3", on: "2027-04-12", amount: 12_000, description: "ROYAL COFFEE INC" },
    ]);
    expect(calls[1]?.body.get("transacted_at[gte]")).toBe(String(seconds("2027-04-05T00:00:00Z")));
  });
  it("wants its owner to sign in again: then we say so", async () => {
    const { feed } = bank(() => account({ status: "inactive" }));
    const ask = { account: "fca_1", since: plainDate("2027-04-05"), timeZone: CHICAGO };
    await expect(feed.lines(ask)).rejects.toMatchObject({ name: "SignedOut" });
    await expect(feed.balance("fca_1")).rejects.toMatchObject({ name: "SignedOut" });
  });

  it("says what is in it, or is asked for tomorrow when the number is old", async () => {
    expect(await bank(() => account()).feed.balance("fca_1")).toBe(1_840_050);
    // What is owed on a card is no money in the bank.
    const card = account({ category: "credit", balance: { as_of: seconds(NOW), current: { usd: -90_000 } } });
    expect(await bank(() => card).feed.balance("fca_1")).toBe(0);
    const old = bank(() => account({ balance: { as_of: seconds("2027-04-01T00:00:00Z"), current: {} } }));
    expect(await old.feed.balance("fca_1")).toBeNull();
    expect(old.calls.at(-1)?.path).toBe("/v1/financial_connections/accounts/fca_1/refresh");
  });
  it("without a yes of Stripe nothing works, and the page says so before", () => {
    expect(makeStripeBank(null, new FakeClock(NOW)).works).toBe(false);
  });
});
