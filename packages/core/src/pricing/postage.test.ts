import { describe, expect, it } from "vitest";
import { cents } from "../shared/money";
import { postageFor } from "./postage";

describe("postage", () => {
  it("is what the bag said, or less, and never more", () => {
    expect(postageFor(cents(550), cents(550))).toEqual({ customerPays: 550, weAdd: 0 });
    expect(postageFor(cents(550), cents(512))).toEqual({ customerPays: 512, weAdd: 0 });
    expect(postageFor(cents(550), cents(598))).toEqual({ customerPays: 550, weAdd: 48 });
  });

  it("always pays for the whole label", () => {
    for (let label = 400; label < 900; label += 7) {
      const { customerPays, weAdd } = postageFor(cents(550), cents(label));
      expect(customerPays + weAdd).toBe(label);
    }
    expect(() => postageFor(cents(0), cents(550))).toThrow("Postage is more than zero");
    expect(() => postageFor(cents(550), cents(0))).toThrow("Postage is more than zero");
  });
});
