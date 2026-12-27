import { HelperSilent } from "@eightblocks/core";
import { afterEach, describe, expect, it, vi } from "vitest";
import { makeResendMailbox } from "./resend";

const EMAIL = {
  to: "dana@example.com",
  subject: "Your coffee is roasted",
  html: "<p>Today</p>",
  text: "Today",
  template: "roasted",
};
const no = (status: number, name: string, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify({ statusCode: status, name, message: "No" }), { status, headers });
const yes = () => new Response(JSON.stringify({ id: "mail_1" }), { status: 200 });

/** What Resend answers, one after the other, and what we did meanwhile. */
function talk(...answers: (Response | Error)[]) {
  const sent: { headers: Record<string, string>; body: Record<string, unknown> }[] = [];
  const waited: number[] = [];
  vi.stubGlobal("fetch", async (_url: string, init: { headers: Record<string, string>; body: string }) => {
    sent.push({ headers: init.headers, body: JSON.parse(init.body) as Record<string, unknown> });
    const answer = answers.shift();
    if (answer instanceof Error) throw answer;
    return answer as Response;
  });
  const mailbox = makeResendMailbox(
    { key: "re_1", from: "Eight Blocks <hello@eightblocks.market>" },
    { now: () => new Date("2027-04-15T19:30:00Z"), pause: async (ms) => void waited.push(ms) },
  );
  return { sent, waited, send: () => mailbox.send(EMAIL, "message-1") };
}
afterEach(() => vi.unstubAllGlobals());

describe("one email at Resend", () => {
  it("goes out with its key, so the same one is never sent twice", async () => {
    const t = talk(yes());
    expect(await t.send()).toEqual({ id: "mail_1" });
    expect(t.sent[0]?.headers["idempotency-key"]).toBe("message-1");
    expect(t.sent[0]?.body).toMatchObject({ to: ["dana@example.com"], subject: "Your coffee is roasted" });
    expect(t.sent[0]?.body).not.toHaveProperty("headers");
  });

  it("too many in one second: it waits as long as it is told, and goes on with the same one", async () => {
    const t = talk(
      no(429, "rate_limit_exceeded", { "retry-after": "2" }),
      no(429, "rate_limit_exceeded"),
      no(429, "rate_limit_exceeded", { "retry-after": "600" }),
      yes(),
    );
    expect(await t.send()).toEqual({ id: "mail_1" });
    expect(t.waited).toEqual([2000, 1000, 5000]);
    expect(new Set(t.sent.map((s) => s.headers["idempotency-key"]))).toEqual(new Set(["message-1"]));
  });

  it("gives up after a while, and the queue tries again later", async () => {
    const t = talk(...Array.from({ length: 6 }, () => no(429, "rate_limit_exceeded")));
    await expect(t.send()).rejects.toMatchObject({ name: "HelperSilent", until: null });
    expect(t.sent).toHaveLength(6);
  });

  it.each(["daily_quota_exceeded", "monthly_quota_exceeded"])(
    "%s: nothing goes before the next day there",
    async (name) => {
      const t = talk(no(429, name));
      const error = await t.send().catch((e: unknown) => e);
      expect(error).toBeInstanceOf(HelperSilent);
      expect((error as HelperSilent).until?.toISOString()).toBe("2027-04-16T00:02:00.000Z");
      expect(t.waited).toEqual([]);
    },
  );

  it("a broken line or a broken server is silence", async () => {
    await expect(talk(new TypeError("fetch failed")).send()).rejects.toBeInstanceOf(HelperSilent);
    await expect(talk(new Response("<html>", { status: 502 })).send()).rejects.toBeInstanceOf(HelperSilent);
    await expect(talk(new Response("<html>", { status: 200 })).send()).rejects.toBeInstanceOf(HelperSilent);
  });

  it("an answer got lost, and the letter is written once more with another link in it: it went out before", async () => {
    expect(await talk(no(409, "invalid_idempotent_request")).send()).toEqual({ id: null });
    const both = talk(no(409, "concurrent_idempotent_requests"));
    await expect(both.send()).rejects.toBeInstanceOf(HelperSilent);
    await expect(talk(no(409, "resource_locked")).send()).rejects.toThrow("409 resource_locked");
  });

  it("a no is a mistake of ours, and says nothing about whom it was for", async () => {
    const error = await talk(no(422, "validation_error"))
      .send()
      .catch((e: Error) => e);
    expect(error).not.toBeInstanceOf(HelperSilent);
    expect((error as Error).message).toBe('Resend refused "roasted": 422 validation_error');
  });
});
