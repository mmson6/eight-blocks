import type { Browser } from "@playwright/test";
import { expect, type Phone, STOPS, roastersTest as test } from "./app";
import { TEAM } from "./shop";
import type { Given } from "./test";

// People of a shop with the app for roasteries, and the tablet that belongs to the shop itself.

export { expect, type Given, STOPS, TEAM, test };
export type PhoneAtWork = Phone<never>;

/** Another phone or tablet, on which nobody has worked before. */
async function nobody(phone: Phone<never>): Promise<void> {
  if (phone.page.url().startsWith(phone.url)) await phone.page.evaluate(() => localStorage.clear());
  await phone.page.goto("about:blank");
  await phone.page.context().clearCookies();
}
/** Opens the app as this person of a team. */
export async function workAs(phone: Phone<never>, who: keyof typeof TEAM, path = "/"): Promise<void> {
  await nobody(phone);
  await phone.signIn(TEAM[who]);
  await phone.open(path);
}

/** Mia is no manager then: she does the taxes, and sees numbers and no customers. */
export const makeAccountant = (given: Given): Promise<unknown> =>
  given.ask("change", {
    table: "roastery_member",
    where: { role: "manager" },
    set: { role: "accountant" },
  });

/** Adds this device to Blue Door as its tablet, as Ana would with her own phone, and opens it. */
export async function shopTablet(
  phone: Phone<never>,
  browser: Browser,
  given: Given,
  o: { readonly place?: "counter" | "roaster" | "packing" | "all"; readonly path?: string } = {},
): Promise<string> {
  const here = phone.page.context();
  await nobody(phone);
  const secret = `made-up-by-the-test-${Date.now()}-${Math.random()}`;
  const app = { "x-app": phone.os === "ios" ? "roaster-ios 1.0.0" : "roaster-android 1.0.0" };
  const asks = await here.request.post(`${phone.url}/v1/roaster-devices`, {
    headers: app,
    data: {
      kind: "tablet",
      platform: phone.os,
      model: phone.by("iPad", "Galaxy Tab A9"),
      secret,
    },
  });
  expect(asks.ok(), await asks.text()).toBe(true);
  const { id, code } = (await asks.json()) as { id: string; code: string };
  const hers = await browser.newContext();
  await given.signedIn(hers, phone.url, TEAM.ana);
  const yes = await hers.request.post(`${phone.url}/v1/roaster/blue-door/devices`, {
    headers: app,
    data: { code },
  });
  expect(yes.ok(), await yes.text()).toBe(true);
  const device = ((await yes.json()) as { id: string }).id;
  if (o.place) {
    const placed = await hers.request.patch(`${phone.url}/v1/roaster/blue-door/devices/${device}`, {
      headers: app,
      data: { place: o.place },
    });
    expect(placed.ok(), await placed.text()).toBe(true);
  }
  await hers.close();
  const signedIn = await here.request.post(`${phone.url}/v1/auth/sign-in/device`, {
    headers: app,
    data: { id, secret },
  });
  expect(signedIn.ok(), await signedIn.text()).toBe(true);
  await phone.open(o.path ?? "/");
  return device;
}

/** Asks the server as somebody else would, with a phone of their own: a customer who stands outside, or Ana at home. */
export async function byAnother<T = Record<string, unknown>>(
  phone: Phone<never>,
  browser: Browser,
  given: Given,
  who: { readonly email: string; readonly name?: string },
  what: `${"GET" | "POST" | "PUT" | "PATCH" | "DELETE"} /${string}`,
  data?: object,
): Promise<T> {
  const [method = "GET", path = "/"] = what.split(" ");
  const theirs = await browser.newContext();
  await given.signedIn(theirs, phone.url, who);
  const answer = await theirs.request.fetch(`${phone.url}/v1${path}`, {
    method,
    headers: {
      "x-app": who.email.endsWith(".example") ? "roaster-ios 1.0.0" : "ios 1.1.0",
      ...(method === "GET" ? {} : { "idempotency-key": crypto.randomUUID() }),
    },
    ...(data ? { data } : {}),
  });
  const text = await answer.text();
  expect(answer.ok(), `${what}: ${text}`).toBe(true);
  await theirs.close();
  return (text ? JSON.parse(text) : {}) as T;
}

/** Whatever reaches a customer leaves ten seconds later. Until then "Undo" stands there. */
export async function itLeaves(phone: Phone<never>, says: RegExp): Promise<void> {
  await expect(phone.text(says)).toBeVisible();
  await phone.page.clock.runFor(11_000);
  await expect(phone.page.getByText("After that it cannot be taken back.")).toHaveCount(0);
}

export const COFFEE = {
  guji: "blue-door/ethiopia-guji-hambela",
  rwanda: "blue-door/rwanda-nyamasheke",
  brazil: "blue-door/brazil-cerrado",
} as const;
/** Which coffees Blue Door sells, by a part of their name. */
export async function coffeeId(
  phone: Phone<never>,
  browser: Browser,
  given: Given,
  part: string,
): Promise<string> {
  const { coffees } = await byAnother<{ coffees: { id: string; name: string }[] }>(
    phone,
    browser,
    given,
    TEAM.ana,
    "GET /roaster/blue-door/coffees",
  );
  const found = coffees.find((c) => c.name.toLowerCase().includes(part.toLowerCase()));
  if (!found) throw new Error(`Blue Door has no coffee named ${part}`);
  return found.id;
}

export const PEOPLE = [
  ["dana@example.com", "Dana Kim", ["guji"]],
  ["webb@example.com", "Dana Webb", ["brazil"]],
  ["elena@example.com", "Elena Ruiz", ["guji", "brazil"]],
  ["owen@example.com", "Owen Lund", ["guji", "rwanda"]],
  ["priya@example.com", "Priya Nair", ["guji"]],
  ["sam@example.com", "Sam Ortiz", ["brazil"]],
] as const;

/** Six people have ordered for Tuesday's roast, and pick it up on Wednesday, April 21, from 10:00 on. Their numbers, by first name. */
export async function sixOrders(given: Given): Promise<Readonly<Record<string, string>>> {
  const numbers: Record<string, string> = {};
  for (const [email, name, coffees] of PEOPLE) {
    const { number } = await given.order({
      email,
      name,
      lines: coffees.map((c) => ({ coffee: COFFEE[c] })),
    });
    numbers[numbers[name.split(" ")[0] ?? name] ? name : (name.split(" ")[0] ?? name)] = number;
  }
  return numbers;
}
/** 8:05 on the morning of the roast, 6:50 and 10:14 on the day of the pickup, 9:20 on a day on which the shop is closed. */
export const AT = {
  roast: "2027-04-20T13:05:00Z",
  morning: "2027-04-21T11:50:00Z",
  counter: "2027-04-21T15:14:00Z",
  monday: "2027-04-26T14:20:00Z",
} as const;
