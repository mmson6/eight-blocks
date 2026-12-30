import type { DevicePlace, Waiting, WhenHere } from "@eightblocks/contracts";

// What a screen in the shop does when somebody presses "I am here" (docs/DESIGN.md, "The app for roasteries"; roasters 9.3, 12.5 and 12.16).

/** What we have to know of the device: null is somebody's own phone or tablet, which rings with a notice, like any other app. */
export interface RingingDevice {
  readonly kind: "tablet" | "phone";
  readonly place: DevicePlace | null;
  readonly whenHere: WhenHere;
  readonly quietUntil: string | null;
}
export interface Ring {
  /** page: the whole screen takes the color of the coffee. line: somebody is in the middle of something, so it is one line above. */
  readonly shows: "page" | "line" | "none";
  readonly who: readonly Waiting[];
  readonly sounds: "again" | "once" | "none";
}

/** Somebody who is still there and whose bag nobody finds rings once more, and so does whoever comes back. */
export const keyOf = (h: Waiting): string => `${h.id} ${h.kind} ${h.since}`;

/**
 * Somebody stands at the door, and whoever saw it is just saying when the shop opens. A line about it would only lie over that sheet. Who comes
 * later than it was opened is news.
 */
export const isBeingAnswered = (h: Waiting, path: string, openedAt: number): boolean =>
  h.kind === "door" && path === "/other-hours" && Date.parse(h.since) <= openedAt;

export function ringFor(o: {
  readonly here: readonly Waiting[];
  readonly device: RingingDevice | null;
  /** Nobody is in the middle of something here. */
  readonly atRest: boolean;
  readonly now: number;
  /** The lines that somebody has closed on this device. */
  readonly closed: readonly string[];
}): Ring {
  const { device } = o;
  const who = o.here.filter((h) => !h.seen && !o.closed.includes(keyOf(h)));
  if (who.length === 0 || device?.whenHere === "nothing") return { shows: "none", who: [], sounds: "none" };
  // Its first pages say it already, and its sound came with the notice.
  if (!device || device.kind === "phone") return { shows: o.atRest ? "none" : "line", who, sounds: "none" };
  const isQuiet = device.quietUntil !== null && Date.parse(device.quietUntil) > o.now;
  const isBesideWork = device.place === "roaster" || device.place === "packing";
  return {
    shows: o.atRest && !(isBesideWork && device.whenHere === "show") ? "page" : "line",
    who,
    sounds: isQuiet
      ? "none"
      : { until_tap: "again" as const, once: "once" as const, show: "none" as const }[device.whenHere],
  };
}

const [EVERY_MS, TIMES] = [15_000, 4];
/** Which of the four sounds is due so long after it began. null: it is over. */
export const soundAt = (since: number, how: Ring["sounds"]): number | null => {
  const nth = Math.floor(since / EVERY_MS);
  return how === "none" || nth >= (how === "once" ? 1 : TIMES) ? null : nth;
};
