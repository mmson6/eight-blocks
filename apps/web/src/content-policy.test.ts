import { describe, expect, it } from "vitest";
import { contentPolicy } from "./content-policy";

const rule = (policy: string, name: string): string[] =>
  policy
    .split("; ")
    .find((r) => r.startsWith(`${name} `))
    ?.split(" ")
    .slice(1) ?? [];

describe("what a page may load", () => {
  const live = contentPolicy("abc", false);

  it("runs only scripts that carry the word of this answer", () => {
    expect(rule(live, "script-src")).toContain("'nonce-abc'");
    expect(rule(live, "script-src")).not.toContain("'unsafe-inline'");
    expect(rule(live, "script-src")).not.toContain("'unsafe-eval'");
  });
  it("knows every address that Stripe asks for", () => {
    for (const host of ["https://js.stripe.com", "https://*.js.stripe.com", "https://hooks.stripe.com"])
      expect(rule(live, "frame-src")).toContain(host);
    expect(rule(live, "connect-src")).toContain("https://api.stripe.com");
    expect(rule(live, "script-src")).toContain("https://connect-js.stripe.com");
  });
  it("lets nobody put our pages into theirs", () => {
    expect(rule(live, "frame-ancestors")).toEqual(["'none'"]);
    expect(rule(live, "object-src")).toEqual(["'none'"]);
  });
});
