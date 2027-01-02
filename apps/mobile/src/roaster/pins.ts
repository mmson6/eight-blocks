import type { AnswerOf, listRoasters } from "@eightblocks/contracts";
import * as w from "@eightblocks/words";
import type { Pin } from "../platform/map.types";

type Pins = AnswerOf<typeof listRoasters>["pins"];

/** "Today", "Tomorrow", "Tue". Later than a week it is only a cup, because "Tue" would mean the next one. */
export function dayOnPin(on: string, today: string): string {
  const said = w.when(on, today);
  if (said === "today" || said === "tomorrow") return w.sentence(said);
  const days = (Date.parse(on) - Date.parse(today)) / 86_400_000;
  return days < 7 ? (w.day(on).split(",")[0] ?? "") : w.monthDay(on);
}

export const pinsOf = (pins: Pins, today: string): Pin[] =>
  pins.map((p) => ({
    slug: p.slug,
    name: p.name,
    at: p.at,
    label: p.open ? (p.nextRoast ? dayOnPin(p.nextRoast, today) : "Ready") : null,
  }));
