import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { holds } from "../testing/holds";
import { FRIENDS_A_YEAR, invitePoints, inviteWord } from "./invite";

describe("the word of a link", () => {
  const none = () => false;
  it("is the first name, and nothing more", () => {
    expect(inviteWord("Dana Kim", none)).toBe("dana");
    expect(inviteWord("  José Álvarez", none)).toBe("jose");
    expect(inviteWord("Anne-Marie O’Neil", none)).toBe("annemarie");
  });
  it("counts on when somebody has it", () => {
    const taken = new Set(["dana", "dana2"]);
    expect(inviteWord("Dana Kim", (w) => taken.has(w))).toBe("dana3");
  });
  it("is “friend” for a name that our letters cannot write, and without a name", () => {
    expect(inviteWord("다나", none)).toBe("friend");
    expect(inviteWord("", none)).toBe("friend");
    expect(inviteWord("J", none)).toBe("friend");
  });
  it("can always stand in an address", async () => {
    await holds([fc.string(), fc.array(fc.string())], (name, taken) => {
      expect(inviteWord(name, (w) => taken.includes(w))).toMatch(/^[a-z][a-z0-9]{1,29}$/);
    });
  });
});

describe("what a friend brings", () => {
  const first = { isSender: false, knowsUs: false, points: 150, brought: 0 };
  it("is the same for both", () => {
    expect(invitePoints(first)).toEqual({ friend: 150, sender: 150 });
  });
  it("is nothing for somebody who knows us, for one’s own link, and when nobody can invite", () => {
    expect(invitePoints({ ...first, knowsUs: true })).toBeNull();
    expect(invitePoints({ ...first, isSender: true })).toBeNull();
    expect(invitePoints({ ...first, points: 0 })).toBeNull();
  });
  it("is only for the friend when somebody has brought enough of them this year", () => {
    expect(invitePoints({ ...first, brought: FRIENDS_A_YEAR - 1 })?.sender).toBe(150);
    expect(invitePoints({ ...first, brought: FRIENDS_A_YEAR })).toEqual({ friend: 150, sender: 0 });
  });
});
