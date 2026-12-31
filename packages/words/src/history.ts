import { day, dayAndTime, deadline, firstName, goesOn, sentence } from "./base";
import { GIFT_NOTES } from "./gifts";
import { PROBLEMS_AT_SHOP } from "./orders";

// What happened to an order, for whoever works in the shop. The website and the app for roasteries say the same.

interface Entry {
  readonly what: string;
  readonly at: string;
  /** A first name of the team, "customer", or null for the clock. */
  readonly by: string | null;
  readonly proof: "name" | "code" | "qr" | "count" | null;
  readonly note: string | null;
}
interface ItsStory {
  readonly status: string;
  readonly get: "pickup" | "shipping";
  readonly today: string;
  readonly roastOn: string | null;
  readonly history: readonly Entry[];
  /** We asked the customer something, and `chosen` is null until they have answered. */
  readonly asks?: { readonly kind: string; readonly answerBy: string; readonly chosen: string | null } | null;
  /** `waits`: nobody has said where it goes. */
  readonly gift?: { readonly to: string; readonly waits: boolean } | null;
  readonly items?: readonly { readonly stopped: boolean }[];
  /** The stop that keeps its bags here, or that came when they had left. */
  readonly stop?: { readonly choice: string | null } | null;
}
export interface HistoryStep {
  readonly name: string;
  readonly detail?: string;
  readonly state: "done" | "next" | "later";
}

/** A tablet of the shop has a name in our tables, and nobody is called "Counter" (`deviceName` in core/use-cases/shop/devices.ts). */
const TABLETS: Readonly<Record<string, string>> = {
  Counter: "at the counter",
  Roaster: "beside the roaster",
  "Packing table": "at the packing table",
  Tablet: "on the shop’s tablet",
  "The shop’s phone": "on the shop’s phone",
};
const placeOf = (by: string): string | undefined => TABLETS[by.replace(/ \d+$/, "")];
/** "by Jamie", or "at the counter" for what somebody tapped there on the tablet of the shop. */
export const byWhom = (by: string): string => placeOf(by) ?? `by ${by}`;
/** "Jamie", or "Somebody at the counter" */
export const whoTapped = (by: string): string => {
  const place = placeOf(by);
  return place ? `Somebody ${place}` : by;
};

const PROOF = { name: "by name", code: "by code", qr: "by QR code", count: "by the count" } as const;
/** "By Jamie, by name", or "Dana said that they have it" */
export const handedBy = (h: Entry, first = "The customer"): string =>
  h.what === "got_it"
    ? `${first} said that they have it`
    : sentence(
        [
          h.by && h.by !== "customer" ? byWhom(h.by) : null,
          h.proof ? PROOF[h.proof] : null,
          h.note === "Photo ID" ? "with a photo ID" : null,
        ]
          .filter(Boolean)
          .join(", "),
      );

const HAPPENED: Readonly<Record<string, string>> = {
  placed: "Ordered",
  changed: "Changed by the customer",
  moved: "Moved to another roast",
  roasted: "Roasted",
  ready: "Ready",
  hold_extended: "Waits longer",
  handed_over: "Handed over",
  got_it: "The customer said that they have it",
  new_time: "A new time",
  counter: "At the counter",
  label_printed: "Label printed",
  label_cancelled: "Label cancelled",
  second_box: "The cancelled label was used, too",
  shipped: "USPS has it",
  late: "Late in the mail",
  returned: "The box came back",
  reshipped: "Goes out again",
  delivered: "Delivered",
  expired: "Nobody came",
  cancelled: "Cancelled",
  refunded: "Money went back",
  problem_reported: "A problem",
  problem_decided: "Solved",
  undone: "Undone",
  shop_asked: "We asked you",
  shop_answered: "You answered",
  batch_stopped: "The batch was stopped",
  batch_choice: "The customer chose",
};

/** What exactly it was: `what:note`. An empty text: another line of the same moment says it already. */
const NOTED: Readonly<Record<string, string>> = {
  "placed:new_bag": "A new bag for another order",
  "moved:next_roast": "They chose the next roast",
  "moved:swap": "They chose another coffee",
  "changed:name": "They changed the name",
  "changed:address": "They changed the address",
  "changed:grind": "They changed the grind",
  "changed:pickup": "They pick it up instead",
  "changed:pickup_instead": "They pick it up instead",
  "changed:ship_instead": "By mail instead",
  "changed:send_again": "They want it sent again",
  "changed:from_shelf": "You had one on the shelf",
  "roasted:the_rest": "The rest of it is here already",
  "moved:the_rest": "It goes on with the rest",
  "shop_asked:ask_shop": "We asked you if it was roasted",
  "shop_answered:cannot_make": "You could not make it",
  "shop_answered:still_here": "You said that it is here",
  "shop_answered:mixed_up": "You said that somebody else has it",
  "shop_answered:was_here": "You said that they have it",
  "batch_choice:new_bag": "They chose a new bag",
  "batch_choice:settled": "",
  "problem_decided:new_bag": "They get a new bag",
  "problem_decided:refund": "",
  "problem_decided:settled": "",
  "problem_decided:turned_up": "It turned up",
  // What somebody tapped at the counter (`makeAtCounter` in core).
  "counter:another_bag:torn": "Another bag, because the first one was open",
  "counter:another_bag:wrong_grind": "Another bag, because of the grind",
  "counter:another_bag:wrong_coffee": "Another bag, because it was the wrong coffee",
  "counter:another_bag:wants_another": "Another bag, because they wanted one",
  "counter:none_left:torn": "The bag was open, and there was no other one",
  "counter:none_left:wrong_grind": "The wrong grind, and there was no other bag",
  "counter:none_left:wrong_coffee": "The wrong coffee, and there was no other bag",
  "counter:none_left:wants_another": "They wanted another bag, and there was none",
  "counter:none_left:not_found": "Nobody could find the bag",
  "undone:forgot": "They forgot it here",
  "undone:somebody_else": "It was the wrong name, and the bag is here",
  "undone:none_left": "They gave the bag back",
  "undone:ready": "Not on the shelf after all",
  "undone:found_again": "The bag is here after all",
};
function nameOf(h: Entry, get: ItsStory["get"]): string | null {
  const { what, note } = h;
  if (what === "problem_reported" && note) return PROBLEMS_AT_SHOP[note] ?? HAPPENED[what] ?? null;
  // The morning after: is it on the shelf, or in the mail?
  if (what === "shop_asked" && note === "late")
    return get === "pickup" ? "We asked you if it is ready" : "We asked you if the box has left";
  if (what === "shop_asked" && note && note !== "ask_shop") return "We asked you where the bag is";
  // By the clock: they had said nothing.
  if (what === "changed" && note === "pickup_instead" && h.by === null)
    return "Nobody answered, so it waits for them here";
  return NOTED[`${what}:${note}`] ?? GIFT_NOTES[note ?? ""] ?? HAPPENED[what] ?? null;
}

const OVER: readonly string[] = ["fulfilled", "expired", "cancelled", "refunded"];
/** Until then nobody can say how it goes on. */
const nextWord = (o: ItsStory, zone: string): HistoryStep | null => {
  if (o.gift?.waits)
    return { name: `${firstName(o.gift.to) || "The friend"} says where it goes`, state: "next" };
  if (o.items && o.items.length > 0 && o.items.every((i) => i.stopped) && !o.stop?.choice)
    return { name: "They choose", detail: "a new bag or the money", state: "next" };
  return o.asks?.chosen === null && ["cannot_make", "returned"].includes(o.asks.kind)
    ? { name: "They choose", detail: `until ${deadline(o.asks.answerBy, zone, o.today)}`, state: "next" }
    : null;
};
/** What happened, and what still comes. */
export function shopHistory(o: ItsStory, zone: string): HistoryStep[] {
  const past: HistoryStep[] = [];
  /** They had chosen it while the box was on its way back, and now it is there. */
  let isPickup = false;
  for (const [i, h] of o.history.entries()) {
    const before = o.history[i - 1];
    // "Nobody could find the bag" says it already.
    const isSaid =
      h.what === "shop_answered" &&
      h.note === "cannot_make" &&
      before?.what === "counter" &&
      before.at === h.at;
    const isAgain = h.what === "changed" && h.note === "pickup_instead" && isPickup;
    if (h.what === "changed") isPickup = h.note === "pickup_instead";
    const name = isSaid || isAgain ? null : nameOf(h, o.get);
    if (!name) continue;
    const by =
      h.what === "handed_over" ? goesOn(handedBy(h)) : h.by && h.by !== "customer" ? byWhom(h.by) : "";
    const step: HistoryStep = {
      name,
      detail: [
        dayAndTime(h.at, zone, o.today),
        h.what === "new_time" && h.note ? `ready ${dayAndTime(h.note, zone, o.today)}` : null,
        h.what === "late" && h.note ? `arrives ${day(h.note, o.today)}` : null,
        by,
      ]
        .filter(Boolean)
        .join(", "),
      state: "done",
    };
    const last = past.at(-1);
    if (last?.name !== step.name || last.detail !== step.detail) past.push(step);
  }
  if (OVER.includes(o.status)) return past;
  const waitsFor = nextWord(o, zone);
  if (waitsFor) return [...past, waitsFor];
  const waits = ["placed", "scheduled"].includes(o.status);
  const later: HistoryStep[] = [
    ...(waits && o.roastOn
      ? [{ name: "Roast", detail: day(o.roastOn, o.today), state: "next" as const }]
      : []),
    ...(o.get === "pickup"
      ? [
          ...(o.status === "ready" ? [] : [{ name: "Ready", state: "later" as const }]),
          { name: "Handed over", detail: "We record who, when, and how", state: "later" as const },
        ]
      : [
          ...(hasLabel(o.history) ? [] : [{ name: "Label", state: "later" as const }]),
          ...(o.status === "shipped" ? [] : [{ name: "USPS has it", state: "later" as const }]),
          { name: "Delivered", state: "later" as const },
        ]),
  ];
  if (!later.some((s) => s.state === "next") && later[0]) later[0] = { ...later[0], state: "next" };
  return [...past, ...later];
}
/** The last one counts: it can be cancelled, and a box that came back needs another one. */
const hasLabel = (history: readonly Entry[]): boolean =>
  history.findLast((h) => ["label_printed", "label_cancelled", "returned"].includes(h.what))?.what ===
  "label_printed";
