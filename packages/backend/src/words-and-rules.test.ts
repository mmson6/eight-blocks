import { readFileSync } from "node:fs";
import { BAG_LB, UNDO_OUT_MINUTES } from "@hereabouts/core";
import * as w from "@hereabouts/words";
import { describe, expect, it } from "vitest";
import { MAIL_NAMES } from "./mail/mail-room";
import { JOBS } from "./worker";

// `words` knows no rule and `core` no sentence. Where a sentence holds a number of a rule, both are compared here.

describe("words that hold a number of a rule", () => {
  it("say how much coffee is in a bag for a business", () => {
    expect(w.POUNDS_OF_A_BAG).toBe(BAG_LB);
    expect(w.inPounds(2)).toBe("10 lb");
  });
  it("wait ten minutes before anybody hears that a delivery is on its way", () => {
    expect(UNDO_OUT_MINUTES).toBe(10);
  });
});

describe("docs/JOBS_AND_MESSAGES.md", () => {
  const doc = readFileSync(new URL("../../../docs/JOBS_AND_MESSAGES.md", import.meta.url), "utf8");
  // The names stand in tables, one after the other: | 5.4 | Ready for pickup | `ready` |
  const listed = (from: string, until: string): string[] =>
    doc
      .slice(doc.indexOf(from), doc.indexOf(until, doc.indexOf(from)))
      .split("\n")
      .filter((line) => line.startsWith("|"))
      .flatMap((line) => [...line.matchAll(/`([a-z][a-z_]+)`/g)].map((m) => m[1] ?? ""));

  it("knows every email, and none that is gone", () => {
    const names = listed("`message_sent.template` holds these names", "## 4. What wakes us up");
    expect([...new Set(names)].sort()).toEqual([...MAIL_NAMES].sort());
  });
  it("knows every job, and none that is gone", () => {
    const names = listed("The table `job` holds these names", "## 3. Every message");
    expect(names.sort()).toEqual(JOBS.map((j) => j.name).sort());
  });
});
