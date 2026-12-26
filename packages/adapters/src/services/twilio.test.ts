import { afterEach, describe, expect, it, vi } from "vitest";
import { makePhoneCaller, voiceFor } from "./twilio";

const settings = { account: "AC1", token: "secret", from: "+13125550100" };
const call = { to: "(773) 555-0118", code: "482913", shop: "Halsted & Sons" };

describe("the voice that reads a code", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("says who calls and reads each number on its own, twice", () => {
    const said = voiceFor("Halsted <Coffee> & Sons", "482913");
    expect(said).toContain("manage the page of Halsted Coffee Sons.");
    expect(said.match(/4<break[^>]*>8<break[^>]*>2<break/g)).toHaveLength(2);
    expect(said).not.toContain("482913");
    expect(said).toMatch(/^<Response>.*<\/Response>$/);
  });

  it("rings the public number, from ours", async () => {
    const fetch = vi.fn(async (_url: string, _o: RequestInit) => new Response("{}", { status: 201 }));
    vi.stubGlobal("fetch", fetch);
    await makePhoneCaller(settings).call(call);
    const [url, sent] = fetch.mock.calls[0] ?? [];
    expect(url).toBe("https://api.twilio.com/2010-04-01/Accounts/AC1/Calls.json");
    const body = sent?.body as URLSearchParams;
    expect([body.get("To"), body.get("From")]).toEqual(["+17735550118", "+13125550100"]);
    // "Max 4000 characters" (https://www.twilio.com/docs/voice/api/call-resource).
    expect(voiceFor("x".repeat(100), "482913").length).toBeLessThan(4000);
    expect([body.get("Timeout"), body.get("Twiml")]).toEqual(["40", voiceFor(call.shop, call.code)]);
  });

  it("comes again when they are busy, and not when they say no", async () => {
    vi.stubGlobal("fetch", async () => new Response("", { status: 503 }));
    await expect(makePhoneCaller(settings).call(call)).rejects.toMatchObject({ name: "HelperSilent" });
    vi.stubGlobal("fetch", async () => new Response("", { status: 400 }));
    await expect(makePhoneCaller(settings).call(call)).rejects.toThrow("Twilio refused the call: 400");
    expect(makePhoneCaller(null).ready).toBe(false);
  });
});
