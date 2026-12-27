import { ApiError } from "@eightblocks/contracts";
import { describe, expect, it } from "vitest";
import { isOurMistake } from "./whose-mistake";

const OURS = "https://eightblocks.market";
const from = (address: string, error: Error = new TypeError("x is not a function")): Error =>
  Object.assign(error, { stack: `${error.name}: ${error.message}\n    at t (${address}:1:4532)` });

describe("whose mistake is it", () => {
  it("ours, when a script of ours stopped", () => {
    expect(isOurMistake(from(`${OURS}/_next/static/chunks/0a1b.js?dpl=7`), OURS)).toBe(true);
    // The way Safari and Firefox write it.
    const safari = Object.assign(new TypeError("undefined is not an object"), {
      stack: `t@${OURS}/_next/static/chunks/0a1b.js:1:4532`,
    });
    expect(isOurMistake(safari, OURS)).toBe(true);
    expect(isOurMistake(from(`${OURS}/_next/static/a.js`, new ApiError("not_yours", 403)), OURS)).toBe(true);
  });

  it.each([
    ["an extension", from("chrome-extension://abc/inject.js")],
    ["an extension in Safari", from("webkit-masked-url://hidden/")],
    ["the script of Stripe", from("https://js.stripe.com/clover/stripe.js")],
    ["offline", from(`${OURS}/_next/a.js`, new TypeError("Failed to fetch"))],
    ["offline, in Safari", from(`${OURS}/_next/a.js`, new TypeError("Load failed"))],
    [
      "somebody went on",
      from(`${OURS}/_next/a.js`, Object.assign(new Error("signal"), { name: "AbortError" })),
    ],
    ["sizes that settle", from(`${OURS}/_next/a.js`, new Error("ResizeObserver loop completed"))],
    ["our API does not answer", from(`${OURS}/_next/a.js`, new ApiError("no_answer", 0))],
    ["no error at all", "a word"],
    ["nothing", null],
  ])("not ours: %s", (_what, error) => {
    expect(isOurMistake(error, OURS)).toBe(false);
  });
});
