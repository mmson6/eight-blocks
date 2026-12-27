import { readdirSync } from "node:fs";
import { OUR_PATHS } from "@eightblocks/core/live";
import { describe, expect, it } from "vitest";
import { isPrivate, PRIVATE, PUBLIC } from "./private-paths";

const folders = readdirSync(new URL("../app", import.meta.url), { withFileTypes: true })
  .filter((f) => f.isDirectory() && !f.name.startsWith("["))
  .map((f) => f.name)
  .sort();

describe("the first word of an address", () => {
  it("is either for everybody or for one person", () => {
    expect([...PRIVATE, ...PUBLIC].sort()).toEqual(folders);
  });

  it("can never be the short address of a shop", () => {
    // A short address has letters and digits only (`roastery_link_name_is_short`).
    for (const name of folders.filter((f) => /^[a-z0-9]{3,30}$/.test(f))) {
      expect(OUR_PATHS as readonly string[], name).toContain(name);
    }
  });

  it("decides whether search engines may show the page", () => {
    const theirs = [
      "/admin",
      "/orders/EB-1042",
      "/roaster/blue-door",
      "/help/talk",
      "/business/fullerton-studio/order",
    ];
    expect(theirs.filter((p) => !isPrivate(p))).toEqual([]);
    const everybodys = ["/", "/chicago/coffee", "/help", "/bluedoor", "/orders-of-the-day", "/business"];
    expect(everybodys.filter(isPrivate)).toEqual([]);
  });
});
