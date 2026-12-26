import { afterEach, describe, expect, it, vi } from "vitest";
import { visitorAddress } from "./visitor-address";

const said = {
  "fly-client-ip": "203.0.113.7",
  // The visitor wrote the first one himself, the host put the second behind it.
  "x-forwarded-for": "8.8.8.8, 203.0.113.7",
};

describe("whose computer it is", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("reads only the header that the host writes", () => {
    vi.stubEnv("CLIENT_ADDRESS_HEADER", "fly-client-ip");
    expect(visitorAddress(new Headers(said))).toBe("203.0.113.7");
    // Somebody who comes past the host has no address, and what he says about himself does not count.
    expect(visitorAddress(new Headers({ "x-forwarded-for": "8.8.8.8" }))).toBe("");
  });

  it("takes the usual one on a computer of ours, where no host stands in front", () => {
    vi.stubEnv("CLIENT_ADDRESS_HEADER", "");
    expect(visitorAddress(new Headers(said))).toBe("8.8.8.8");
    expect(visitorAddress(new Headers())).toBe("");
  });
});
