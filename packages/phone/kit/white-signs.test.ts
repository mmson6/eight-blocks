import { describe, expect, it } from "vitest";
import { heard, type Word, withoutWord, withWord } from "./white-signs";

const [list, coffee, ring] = [{}, {}, {}];
const none: readonly Word[] = [];

describe("The clock and the battery", () => {
  it("follow the page that came last, and the one before it once that is gone", () => {
    const both = withWord(withWord(none, list, false), coffee, true);
    expect(heard({ pages: both, above: none })).toBe(true);
    expect(heard({ pages: withoutWord(both, coffee), above: none })).toBe(false);
  });
  it("do not follow a page that gets another color below the one people see", () => {
    const both = withWord(withWord(none, list, false), coffee, false);
    expect(heard({ pages: withWord(both, list, true), above: none })).toBe(false);
  });
  it("follow what lies above every page, whichever page comes below it", () => {
    const above = withWord(none, ring, true);
    expect(heard({ pages: withWord(none, coffee, false), above })).toBe(true);
  });
  it("follow the look of the phone where nobody says anything", () => {
    expect(heard({ pages: none, above: none })).toBeNull();
  });
  it("are told nothing where nothing changes", () => {
    const one = withWord(none, list, true);
    expect(withWord(one, list, true)).toBe(one);
    expect(withoutWord(one, coffee)).toBe(one);
  });
});
