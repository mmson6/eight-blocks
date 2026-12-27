"use client";

import { ApiError, handOver, type InputOf } from "@eightblocks/contracts";
import { askApi } from "../browser/api";

// A counter without a signal: the bag is handed over all the same. The tap stays in this browser with its time, and
// goes out when the connection is back (Web 7.18).

export type Tap = InputOf<typeof handOver>;
const PLACE = "eb_taps";

const read = (): Tap[] => {
  try {
    const kept: unknown = JSON.parse(window.localStorage.getItem(PLACE) ?? "[]");
    return Array.isArray(kept) ? (kept as Tap[]) : [];
  } catch {
    return [];
  }
};
const write = (taps: readonly Tap[]): void => {
  try {
    window.localStorage.setItem(PLACE, JSON.stringify(taps));
  } catch {
    // A browser that keeps nothing: the page says that the tap did not go out.
  }
};

export const keepTap = (tap: Tap): boolean => {
  write([...read().filter((t) => t.params.number !== tap.params.number), tap]);
  return read().some((t) => t.params.number === tap.params.number);
};
export const tapsKept = (): number => read().length;

/** Sends what waited. What the server refuses for good is not tried again; it says so to whoever looks at the order. */
export async function sendTaps(): Promise<number> {
  let sent = 0;
  for (const tap of read()) {
    try {
      await askApi(handOver, tap);
      sent += 1;
    } catch (error) {
      if (!(error instanceof ApiError) || error.code === "no_answer" || error.status >= 500) break;
    }
    write(read().filter((t) => t.params.number !== tap.params.number));
  }
  return sent;
}
