import { generateKeyPairSync } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { makeNoticeSender } from "./push";

const pem = (key: ReturnType<typeof generateKeyPairSync>["privateKey"]) =>
  (key as unknown as { export(o: object): string }).export({ type: "pkcs8", format: "pem" }).toString();
const elliptic = generateKeyPairSync("ec", { namedCurve: "P-256" });
const rsa = generateKeyPairSync("rsa", { modulusLength: 2048 });

let clock = new Date("2027-04-20T14:00:00Z");
const sender = makeNoticeSender(
  {
    apple: {
      teamId: "TEAM123456",
      keyId: "KEY1234567",
      privateKey: pem(elliptic.privateKey),
      appIds: { customer: "market.eightblocks.app", roaster: "market.eightblocks.roasters" },
      isSandbox: false,
    },
    google: {
      projectId: "eight-blocks",
      email: "push@eight-blocks.iam.gserviceaccount.com",
      // As it stands in a setting of one line.
      privateKey: pem(rsa.privateKey).replaceAll("\n", "\\n"),
    },
  },
  () => clock,
);
const notice = {
  title: "Ready to pick up",
  body: "Your Guji Hambela is on the shelf.",
  kind: "ready",
  topic: "orders",
  opens: "/orders/EB-1042",
  pile: "EB-1042",
  urgent: false,
  until: new Date("2027-04-21T14:00:00Z"),
};

type Call = [url: string, init: RequestInit & { headers: Record<string, string> }];
/** Answers one after the other. */
function answers(...all: Response[]) {
  const fetch = vi.fn(async (..._call: Call) => all.shift() ?? new Response("{}", { status: 500 }));
  vi.stubGlobal("fetch", fetch);
  return fetch;
}
const says = (status: number, body: object = {}, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers });
const bodyOf = (call: Call | undefined) => JSON.parse(String(call?.[1].body));
const claims = (word = "") => {
  const [head = "", body = ""] = word.replace(/^bearer /i, "").split(".");
  const read = (part: string) => JSON.parse(Buffer.from(part, "base64url").toString());
  return { head: read(head), body: read(body) };
};

describe("a notice for an iPhone", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("goes to Apple with our signature, its buttons and the page it opens", async () => {
    const fetch = answers(says(200, {}, { "apns-id": "A1" }));
    expect(await sender.send({ platform: "ios", token: "abc" }, notice, "ready:1")).toEqual({ id: "A1" });
    const [url, { headers }] = fetch.mock.calls[0] as Call;
    expect(url).toBe("https://api.push.apple.com/3/device/abc");
    expect(headers).toMatchObject({
      "apns-topic": "market.eightblocks.app",
      "apns-push-type": "alert",
      "apns-expiration": String(notice.until.getTime() / 1000),
    });
    expect(claims(headers.authorization)).toEqual({
      head: { alg: "ES256", kid: "KEY1234567" },
      body: { iss: "TEAM123456", iat: clock.getTime() / 1000 },
    });
    expect(bodyOf(fetch.mock.calls[0] as Call)).toEqual({
      aps: {
        alert: { title: "Ready to pick up", body: "Your Guji Hambela is on the shelf." },
        category: "ready",
        "thread-id": "EB-1042",
        sound: "default",
        "interruption-level": "active",
      },
      body: { opens: "/orders/EB-1042", kind: "ready" },
    });
  });

  it("takes the same place on the screen when it comes twice, and Apple takes 64 letters", async () => {
    const fetch = answers(says(200), says(200), says(200));
    const long = `ready:${"x".repeat(200)}`;
    for (const key of [long, long, `${long}y`])
      await sender.send({ platform: "ios", token: "abc" }, notice, key);
    const places = (fetch.mock.calls as Call[]).map((c) => c[1].headers["apns-collapse-id"]);
    expect(places[0]).toBe(places[1]);
    expect(places[2]).not.toBe(places[0]);
    expect(places[0]?.length).toBe(64);
  });

  it("signs again after a while, and not each time", async () => {
    const fetch = answers(says(200), says(200), says(200));
    const word = async () => {
      await sender.send({ platform: "ios", token: "abc" }, notice, "k");
      return (fetch.mock.calls.at(-1) as Call)[1].headers.authorization;
    };
    const first = await word();
    clock = new Date(clock.getTime() + 30 * 60_000);
    expect(await word()).toBe(first);
    clock = new Date(clock.getTime() + 30 * 60_000);
    expect(await word()).not.toBe(first);
  });

  it("says when the app is gone, waits when Apple is busy, and is loud when they say no", async () => {
    const send = () => sender.send({ platform: "ios", token: "abc" }, notice, "k");
    answers(says(410, { reason: "Unregistered" }), says(400, { reason: "BadDeviceToken" }));
    expect(await send()).toBe("gone");
    expect(await send()).toBe("gone");
    answers(says(503), says(403, { reason: "ExpiredProviderToken" }));
    await expect(send()).rejects.toMatchObject({ name: "HelperSilent" });
    await expect(send()).rejects.toMatchObject({ name: "HelperSilent" });
    answers(says(400, { reason: "BadTopic" }));
    await expect(send()).rejects.toThrow("Apple refused a notice: 400 BadTopic");
  });
});

describe("a notice for an Android phone", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("asks Google for a key first, keeps it, and sends only data", async () => {
    clock = new Date("2027-04-20T14:00:00Z");
    const fetch = answers(
      says(200, { access_token: "G1", expires_in: 3599 }),
      says(200, { name: "m/1" }),
      says(200, { name: "m/2" }),
    );
    const phone = { platform: "android", token: "abc" } as const;
    expect(await sender.send(phone, notice, "ready:1")).toEqual({ id: "m/1" });
    expect(await sender.send(phone, { ...notice, urgent: true }, "ready:2")).toEqual({ id: "m/2" });
    const [asked, one, two] = fetch.mock.calls as Call[];
    expect(asked?.[0]).toBe("https://oauth2.googleapis.com/token");
    const assertion = new URLSearchParams(String(asked?.[1].body)).get("assertion") ?? "";
    expect(claims(assertion).head).toEqual({ alg: "RS256", typ: "JWT" });
    expect(claims(assertion).body).toMatchObject({
      iss: "push@eight-blocks.iam.gserviceaccount.com",
      scope: "https://www.googleapis.com/auth/firebase.messaging",
    });
    expect(one?.[0]).toBe("https://fcm.googleapis.com/v1/projects/eight-blocks/messages:send");
    expect(one?.[1].headers.authorization).toBe("Bearer G1");
    const { message } = bodyOf(one);
    expect(message).toMatchObject({
      token: "abc",
      data: {
        title: "Ready to pick up",
        message: "Your Guji Hambela is on the shelf.",
        categoryId: "ready",
        channelId: "orders",
        threadIdentifier: "EB-1042",
      },
      android: { priority: "HIGH", ttl: "86400s" },
    });
    // Google takes nothing but text there.
    expect(Object.values(message.data).every((v) => typeof v === "string")).toBe(true);
    expect(JSON.parse(message.data.body)).toEqual({ opens: "/orders/EB-1042", kind: "ready" });
    expect(bodyOf(two).message.data.channelId).toBe("safety");
  });

  it("says when the app is gone, and comes again when they are busy", async () => {
    const send = () => sender.send({ platform: "android", token: "abc" }, notice, "k");
    const gone = { error: { status: "NOT_FOUND", details: [{ errorCode: "UNREGISTERED" }] } };
    answers(says(404, gone), says(429), says(400, { error: { status: "INVALID_ARGUMENT" } }));
    expect(await send()).toBe("gone");
    await expect(send()).rejects.toMatchObject({ name: "HelperSilent" });
    await expect(send()).rejects.toThrow("Google refused a notice: 400 INVALID_ARGUMENT");
  });
});

it("without the keys nothing is ready", () => {
  expect(makeNoticeSender({ apple: null, google: null }).ready).toEqual({ ios: false, android: false });
});
