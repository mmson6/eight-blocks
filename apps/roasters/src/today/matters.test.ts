import type { RoastPlan, Today, WorkLine } from "@eightblocks/contracts";
import { describe, expect, it } from "vitest";
import type { LineHere } from "../taps/after";
import { bagsIn, byCoffee, dayOf } from "./matters";

const item = (name: string, stopped = false, quantity = 1): WorkLine["items"][number] =>
  ({
    item: name,
    product: name,
    name,
    size: "12 oz",
    quantity,
    look: { color: "#8A5A3C" },
    stopped,
  }) as never;
const line = (called: string, items = [item("Guji")], more: Partial<LineHere> = {}): LineHere =>
  ({
    number: `EB-${called}`,
    called,
    person: called,
    name: called,
    pickupFrom: null,
    items,
    bags: items.reduce((n, i) => n + i.quantity, 0),
    stopped: items.some((i) => i.stopped),
    state: items.every((i) => i.stopped)
      ? { is: "stays_in_shop", isTold: true }
      : { is: "ready", isLastDay: false },
    ...more,
  }) as LineHere;

const now = "2027-04-21T22:40:00Z";
const today = (more: Partial<Today> = {}): Today =>
  ({
    now,
    late: [],
    questions: [],
    keepBack: [],
    stops: [],
    toShip: [],
    forBusinesses: [],
    cameBack: [],
    offShelf: [],
    fresher: [],
    roast: null,
    next: null,
    newTimes: [],
    closing: { at: "2027-04-21T22:45:00Z", counted: null },
    ...more,
  }) as unknown as Today;
const day = (
  o: { today?: Partial<Today>; pickups?: LineHere[]; toSetAside?: LineHere[]; plan?: RoastPlan } = {},
) =>
  dayOf({
    work: { today: "2027-04-21", timeZone: "America/Chicago", role: "owner" },
    today: today(o.today),
    here: [],
    plan: o.plan ?? null,
    toSetAside: o.toSetAside ?? [],
    toKeep: [],
    pickups: o.pickups ?? [],
  });

describe("bags of a stopped roast", () => {
  const half = line("Dana Kim", [item("Guji", true), item("House", false, 2)]);
  const all = line("Owen Lund", [item("Guji", true)]);

  it("count nowhere, because nobody puts them on the shelf or hands them over", () => {
    expect(bagsIn([half])).toBe(2);
    expect(byCoffee([half]).map((c) => c.name)).toEqual(["House"]);
    // Whoever looks at an order of which nothing goes sees all of it.
    expect(bagsIn([all])).toBe(1);
  });
  it("the count comes ten minutes before closing, stays for the evening, and is not there the next morning", () => {
    const at = (now: string) =>
      day({ pickups: [line("Dana")], today: { now, closing: { at: "2027-04-21T22:45:00Z", counted: null } } })
        .stage.is;
    expect(at("2027-04-21T22:34:00Z")).toBe("calm");
    expect(at("2027-04-21T22:36:00Z")).toBe("count");
    expect(at("2027-04-22T01:00:00Z")).toBe("count");
    expect(at("2027-04-22T12:30:00Z")).toBe("calm");
  });
  it("nobody looks for them when the shelf is counted before closing", () => {
    expect(day({ pickups: [half, all] }).stage).toMatchObject({ is: "count", bags: 2, people: 1 });
    const only = day({ pickups: [all] });
    expect(only.stage.is).toBe("calm");
    expect(only.rows).toEqual([]);
    // But they still stand in the list, in red, until their customer has chosen.
    expect(only.shelf).toHaveLength(1);
  });
  it("a box with one of them in it comes first, before the boxes that are late", () => {
    const why = (is: string) => ({ ...line("Rosa Diaz", [item("Guji", true), item("House")]), why: is });
    const { rows } = day({
      pickups: [],
      today: { closing: null, keepBack: [why("stopped"), why("part")] as never },
    });
    expect(rows.map((r) => [r.title, r.shade])).toEqual([
      ["Do not send Rosa’s box", "red"],
      ["Take the Guji out of Rosa’s box", "red"],
    ]);
    expect(rows[0]?.to).toMatch(/EB-Rosa/);
  });
});

describe("a roast that is stopped", () => {
  it("stands above everything else until its bags are off the shelf", () => {
    const stop = {
      id: "s1",
      kind: "safety" as const,
      coffee: "Ethiopia Guji Hambela",
      roastedOn: "2027-04-20",
    };
    const why = { ...line("Rosa Diaz", [item("Guji", true)]), why: "stopped" };
    const both = { closing: null, stops: [stop, { ...stop, id: "s2" }], keepBack: [why] as never };
    const { stage, rows } = day({ pickups: [], today: both });
    expect(stage).toMatchObject({
      is: "stop",
      id: "s1",
      title: "Take the April 20 Guji Hambela off the shelf",
      why: "Nobody should drink it",
    });
    expect(rows.map((r) => [r.title, r.shade])).toEqual([
      ["Take the April 20 Guji Hambela off the shelf", "red"],
      ["Do not send Rosa’s box", "red"],
    ]);
    expect(rows[0]?.to).toMatch(/s2/);
  });
});

describe("a question to the shop", () => {
  it("is the same one as on its own page", () => {
    const q = (id: string, kind: string) => ({
      id,
      kind,
      name: "Dana Kim",
      answerBy: "2027-04-22T17:00:00Z",
    });
    const { rows } = day({
      today: { closing: null, questions: [q("1", "given_to_someone_else"), q("2", "not_there")] as never },
    });
    expect(rows.map((r) => r.title)).toEqual([
      "Who picked up Dana’s bag?",
      "Is Dana’s bag still on your shelf?",
    ]);
  });
});
