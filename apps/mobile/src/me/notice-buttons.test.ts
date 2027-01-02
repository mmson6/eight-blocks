import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { afterTap, NOTICE_BUTTONS, NOTICE_TOPICS, remindWhen } from "./notice-buttons";

describe("a tap on a notice", () => {
  it.each([
    [null, "/orders/EB-1042", { open: "/order/EB-1042" }],
    ["see", "/orders/EB-1042/stopped/9", { open: "/stopped/EB-1042/9" }],
    ["friend", "/orders/EB-1042", { open: "/friend?number=EB-1042" }],
    ["not_me", "/orders/EB-1042", { open: "/problem/EB-1042/counter" }],
    ["missing", "/orders/EB-1042", { open: "/problem/EB-1042/missing" }],
    ["ship", "/orders/EB-1042", { open: "/ship/EB-1042" }],
    ["brew", "/shelf/1f:2e", { open: "/brew?bag=1f%3A2e" }],
    ["see", "/shelf/again/blue-door/guji", { open: "/buy-again?shop=blue-door&coffee=guji" }],
    ["at_five", "/shelf/again/blue-door/guji", { remind: "at_five" }],
    ["nothing", "/shelf/again/blue-door/guji", null],
    // A page that only the website has.
    [null, "/account/emails", { web: "/account/emails" }],
  ])("%s on %s", (button, opens, does) => {
    expect(afterTap({ opens, button })).toEqual(does);
  });

  it("every button leads somewhere", () => {
    for (const [kind, buttons] of Object.entries(NOTICE_BUTTONS))
      for (const { id } of buttons.filter((b) => b.id !== "nothing")) {
        const opens = ["runs_out", "at_its_best"].includes(kind) ? "/shelf/1f" : "/orders/EB-1042";
        expect([kind, id, afterTap({ opens, button: id }) !== null]).toEqual([kind, id, true]);
      }
  });

  it("knows the messages that our server sends to a phone, and their topics", () => {
    const doc = readFileSync(new URL("../../../../docs/JOBS_AND_MESSAGES.md", import.meta.url), "utf8");
    const names = [...doc.matchAll(/`([a-z_]+)`/g)].map((m) => m[1]);
    expect(Object.keys(NOTICE_BUTTONS).filter((kind) => !names.includes(kind))).toEqual([]);
    const phones = readFileSync(
      new URL("../../../../packages/core/src/use-cases/account/phones.ts", import.meta.url),
      "utf8",
    );
    const topics = [...(/PHONE_TOPICS = \[([^\]]+)\]/.exec(phones)?.[1] ?? "").matchAll(/"(\w+)"/g)].map(
      (m) => m[1],
    );
    expect(topics).toHaveLength(7);
    // The order on the lock screen is no notice. It has a switch and no channel.
    expect(NOTICE_TOPICS.map((t) => t.id)).toEqual(
      expect.arrayContaining(topics.filter((t) => t !== "lock_screen")),
    );
  });
});

describe("a reminder", () => {
  const at = (hour: number, minute = 0) => new Date(2027, 3, 15, hour, minute);
  it.each([
    ["at_five", at(8), at(17)],
    ["at_five", at(17, 30), at(19, 30)],
    // Not after nine.
    ["at_five", at(19, 30), at(20, 45)],
    ["at_five", at(20, 40), new Date(2027, 3, 16, 9)],
    ["at_five", at(23, 10), new Date(2027, 3, 16, 9)],
    ["tomorrow", at(14), new Date(2027, 3, 16, 9)],
  ] as const)("%s, pressed at %s, comes at %s", (how, now, then) => {
    expect(remindWhen(how, now)).toEqual(then);
  });
});
