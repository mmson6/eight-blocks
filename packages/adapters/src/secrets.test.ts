import { describe, expect, it } from "vitest";
import { makeSecrets } from "./secrets";

const ours = makeSecrets("a-key-of-ours");
const theirs = makeSecrets("another-key");

describe("what we sign and what we close", () => {
  it("a signed text can be read by everybody, and changed by nobody", () => {
    const signed = ours.sign("connect shop-1");
    expect(ours.readSigned(signed)).toBe("connect shop-1");
    expect(theirs.readSigned(signed)).toBeNull();
    expect(ours.readSigned(`${signed}x`)).toBeNull();
    expect(ours.readSigned("")).toBeNull();
  });

  it("a closed text opens only with our key, and looks different every time", () => {
    const text = JSON.stringify(["shpat_1", null, "ünïcode"]);
    const [a, b] = [ours.seal(text), ours.seal(text)];
    expect(a).not.toBe(b);
    expect(a).not.toContain("shpat_1");
    expect([ours.unseal(a), ours.unseal(b)]).toEqual([text, text]);
    expect(theirs.unseal(a)).toBeNull();
  });

  it("one letter changed, and it stays closed", () => {
    const closed = ours.seal("shpat_1");
    for (const at of [0, 20, closed.length - 4]) {
      const other = closed[at] === "A" ? "B" : "A";
      expect(ours.unseal(closed.slice(0, at) + other + closed.slice(at + 1)), String(at)).toBeNull();
    }
    expect(ours.unseal("")).toBeNull();
    expect(ours.unseal("short")).toBeNull();
  });
});
