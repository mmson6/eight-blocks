import { readdirSync, readFileSync } from "node:fs";
import { type AlertTopic, BAG_LB, hearsAtFirst, mayHear, UNDO_OUT_MINUTES } from "@eightblocks/core";
import * as w from "@eightblocks/words";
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

describe("the switches of a team", () => {
  // A switch that no email asks for is a promise that nobody keeps.
  const source = (file: string) => readFileSync(new URL(file, import.meta.url), "utf8");
  const mails = readdirSync(new URL("./mail/", import.meta.url))
    .filter((f) => /-mails\.ts$/.test(f))
    .map((f) => source(`./mail/${f}`))
    .join("\n");
  const [, named = ""] =
    /export type AlertTopic =([^;]+);/.exec(source("../../core/src/use-cases/shop/team.ts")) ?? [];
  const topics = [...named.matchAll(/"(\w+)"/g)].map(([, topic]) => topic as AlertTopic);

  it.each(topics.filter((t) => t !== "browser_sound"))(
    "an email goes only to whoever wants it: %s",
    (topic) => {
      expect(mails).toMatch(new RegExp(`(whoHears|toReaders)\\([^;]*?"${topic}"|wants\\("${topic}"\\)`));
    },
  );
  it("one is no email: the sound on the page of today", () => {
    expect(topics).toContain("browser_sound");
    expect(source("../../adapters/src/postgres/read/work.ts")).toContain('"browser_sound"');
  });
  it("nobody hears of anything that they cannot switch off", () => {
    for (const topic of topics)
      for (const role of ["owner", "manager", "staff", "accountant"] as const)
        if (hearsAtFirst(topic, role)) expect(mayHear(topic, role)).toBe(true);
    // Staff and the accountant get no email that they have not asked for.
    expect(topics.filter((t) => hearsAtFirst(t, "staff"))).toEqual(["browser_sound"]);
    expect(topics.filter((t) => mayHear(t, "accountant"))).toEqual(["tax_date"]);
    expect(topics.filter((t) => hearsAtFirst(t, "accountant"))).toEqual([]);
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
