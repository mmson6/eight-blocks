import { expect, it } from "vitest";
import { plain } from "./plain";

it("leaves out what is nothing, however deep it lies, and keeps a zero and an empty word", () => {
  const says = { day: "", steps: null, bag: null, part: 0, bags: [{ name: "Guji", more: null }] };
  expect(plain({ turns: [{ from: 1, says }] })).toEqual({
    turns: [{ from: 1, says: { day: "", part: 0, bags: [{ name: "Guji" }] } }],
  });
});
