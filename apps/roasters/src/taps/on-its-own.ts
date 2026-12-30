import { sendTaps } from "@eightblocks/contracts";
import { onPaper } from "@eightblocks/phone/api/ask";
import { useEffect } from "react";
import { AppState } from "react-native";
import { outside } from "../platform/outside";
import type { LaterCall } from "../platform/outside.types";
import { serverNow } from "../shop/pulse";
import { CALLS, type OneCall, sendNow, unsent as unsentWords, whenWordsChange } from "./leaves";
import { asWaiting, type KeptTap, unsentTaps, whenTapsChange } from "./queue";

// What waits for a signal goes out also while the app is closed (rule 34). iOS and Android run nothing of ours then, so the phone itself gets the
// calls, ready to send. Our server does each one once, whoever was faster: the phone, or the app when somebody opens it again.

const A_DAY = 24 * 3_600_000;
const MOST = 100;

async function tapsOf(shop: string, taps: readonly KeptTap[]): Promise<LaterCall | null> {
  // Nobody knows when the phone gets through, so each tap says its hour, by the clock of our server.
  const ahead = serverNow() - Date.now();
  const body = {
    taps: taps.map((t) => ({ ...asWaiting(t), at: new Date(t.at + ahead).toISOString() })),
  };
  const paper = await onPaper(sendTaps, { params: { shop }, body });
  return paper && { ...paper, until: Date.now() + A_DAY };
}
async function wordsOf({ call, input, key }: OneCall, until: number): Promise<LaterCall | null> {
  const paper = await onPaper(CALLS[call], input as never, { key });
  return paper && { ...paper, until };
}

/** The phone has something of ours to send. */
let hasSome = false;
async function handOver(): Promise<void> {
  const taps = unsentTaps();
  const calls = [
    ...[...new Set(taps.map((t) => t.shop))].map((shop) =>
      tapsOf(shop, taps.filter((t) => t.shop === shop).slice(0, MOST)),
    ),
    ...unsentWords().flatMap((one) => one.calls.map((x) => wordsOf(x, one.goesAt + A_DAY))),
  ];
  const all = (await Promise.all(calls)).filter((x) => x !== null);
  if (all.length === 0 && !hasSome) return;
  hasSome = all.length > 0;
  outside.sendLater(all);
}

/** A usual tap is with our server long before that. */
const SOON = 2_000;
let timer: ReturnType<typeof setTimeout> | undefined;
const soon = (): void => {
  clearTimeout(timer);
  timer = setTimeout(() => void handOver(), SOON);
};
whenTapsChange(soon);
whenWordsChange(soon);

/** Stands once in the app. Whoever leaves it does not come back for "Undo", so the ten seconds are over as well. */
export function useSendsOnLeaving(): void {
  useEffect(() => {
    const listener = AppState.addEventListener("change", (is) => {
      if (is !== "background") return;
      void sendNow();
      void handOver();
    });
    return () => listener.remove();
  }, []);
}
