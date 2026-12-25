// Something happened after paying, and the customer decides how it goes on (Web 3.15, 3.19 to 3.21,
// 3.37, 3.43). docs/FLOWS.md explains it. The database keeps the same kinds in `order_choice.kind`.

export type ChoiceKind =
  | "moved" // the roast day
  | "cannot_make"
  | "returned" // the box came back to the shop
  | "shop_closed" // during its own hours, or the bag was not ready although we had said so
  | "not_ready" // nobody pressed "Ready" for a day (overdue.ts)
  | "late"; // the box, by three days

export type ChoiceOption =
  | "new_day" // the new roast day is fine
  | "next_roast"
  | "swap" // a similar coffee; we pay a difference
  | "pick_up" // two more days, or the box waits at the shop
  | "ship"
  | "wait"
  | "new_bag"
  | "refund";

export interface Choice {
  readonly options: readonly ChoiceOption[];
  /** What happens when nobody answers in time, the first time (`whenSilent`). */
  readonly withoutAnswer: ChoiceOption;
  /** Asked once more after a few days, and then the money goes back. */
  readonly askedTwice: boolean;
}

export const CHOICES: Readonly<Record<ChoiceKind, Choice>> = {
  moved: { options: ["new_day", "refund"], withoutAnswer: "new_day", askedTwice: false },
  cannot_make: { options: ["next_roast", "swap", "refund"], withoutAnswer: "refund", askedTwice: false },
  returned: { options: ["ship", "pick_up"], withoutAnswer: "pick_up", askedTwice: false },
  shop_closed: { options: ["pick_up", "ship", "refund"], withoutAnswer: "pick_up", askedTwice: false },
  not_ready: { options: ["wait", "refund"], withoutAnswer: "wait", askedTwice: true },
  late: { options: ["refund", "new_bag", "wait"], withoutAnswer: "wait", askedTwice: true },
};

/** Silence can stand for "yes" to a new day this much later. For a longer wait it means the money back. */
export const LONGEST_SILENT_DELAY_DAYS = 30;

/** Kinds that count as the same delay: the shop needs longer than it had said. */
const NOT_YET: readonly ChoiceKind[] = ["moved", "not_ready"];

/**
 * What happens when nobody answers. Saying nothing is a "yes" only once. When the day moves again, the
 * bag is late again or the door is closed again, the money goes back. For delays this is the law (16 CFR
 * 435.2(b), orders by internet); we keep it for the other kinds too. A box with a wrong address waits.
 */
export function whenSilent(
  kind: ChoiceKind,
  delay: { readonly asked: readonly ChoiceKind[]; readonly daysLater?: number } = { asked: [] },
): ChoiceOption {
  if (kind === "returned") return CHOICES.returned.withoutAnswer;
  const before = delay.asked.some(
    (earlier) => earlier === kind || (NOT_YET.includes(kind) && NOT_YET.includes(earlier)),
  );
  const tooLong = kind === "moved" && (delay.daysLater ?? 0) > LONGEST_SILENT_DELAY_DAYS;
  return before || tooLong ? "refund" : CHOICES[kind].withoutAnswer;
}

/** A box that USPS sent back by mistake can also be given up for the money. A wrong address cannot. */
export function choiceOptions(kind: ChoiceKind, carrierAtFault = false): readonly ChoiceOption[] {
  const { options } = CHOICES[kind];
  return kind === "returned" && carrierAtFault ? [...options, "refund"] : options;
}
