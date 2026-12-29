import { day, dayAndTime, goesOn, sentence } from "./base";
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
  late: "Late",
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

/** What somebody tapped at the counter (`makeAtCounter` in core): `another_bag:torn` */
const AT_COUNTER: Readonly<Record<string, string>> = {
  "another_bag:torn": "Another bag, because the first one was open",
  "another_bag:wrong_grind": "Another bag, because of the grind",
  "another_bag:wrong_coffee": "Another bag, because it was the wrong coffee",
  "another_bag:wants_another": "Another bag, because they wanted one",
  "none_left:torn": "The bag was open, and there was no other one",
  "none_left:wrong_grind": "The wrong grind, and there was no other bag",
  "none_left:wrong_coffee": "The wrong coffee, and there was no other bag",
  "none_left:wants_another": "They wanted another bag, and there was none",
  "none_left:not_found": "Nobody could find the bag",
};
const UNDONE: Readonly<Record<string, string>> = {
  forgot: "They forgot it here",
  somebody_else: "It was the wrong name, and the bag is here",
  none_left: "They gave the bag back",
};

/** What happened, and what still comes. */
export function shopHistory(o: ItsStory, zone: string): HistoryStep[] {
  const past = o.history.flatMap((h): HistoryStep[] => {
    const usual = HAPPENED[h.what];
    if (!usual) return [];
    const kind = h.what === "problem_reported" && h.note ? PROBLEMS_AT_SHOP[h.note] : undefined;
    const counter = h.what === "counter" ? AT_COUNTER[h.note ?? ""] : undefined;
    const by =
      h.what === "handed_over" ? goesOn(handedBy(h)) : h.by && h.by !== "customer" ? byWhom(h.by) : "";
    return [
      {
        name: kind ?? counter ?? GIFT_NOTES[h.note ?? ""] ?? UNDONE[h.note ?? ""] ?? usual,
        detail: [
          dayAndTime(h.at, zone, o.today),
          h.what === "new_time" && h.note ? `ready ${dayAndTime(h.note, zone, o.today)}` : null,
          by,
        ]
          .filter(Boolean)
          .join(", "),
        state: "done",
      },
    ];
  });
  const over = ["fulfilled", "expired", "cancelled", "refunded"].includes(o.status);
  if (over) return past;
  const seen = new Set(o.history.map((h) => h.what));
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
          ...(seen.has("label_printed") ? [] : [{ name: "Label", state: "later" as const }]),
          ...(o.status === "shipped" ? [] : [{ name: "USPS has it", state: "later" as const }]),
          { name: "Delivered", state: "later" as const },
        ]),
  ];
  if (!later.some((s) => s.state === "next") && later[0]) later[0] = { ...later[0], state: "next" };
  return [...past, ...later];
}
