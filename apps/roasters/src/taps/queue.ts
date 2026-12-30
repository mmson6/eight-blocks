import { type AnswerOf, sendTaps, type WaitingTap } from "@eightblocks/contracts";
import { ApiError, ask } from "@eightblocks/phone/api/ask";
import { makeShared } from "@eightblocks/phone/api/shared";
import { feel } from "@eightblocks/phone/platform/feel";
import { keep, keptValue } from "@eightblocks/phone/platform/kept-value";
import { randomUUID } from "expo-crypto";
import { askPulse, beat } from "../shop/pulse";
import { renewWork } from "../shop/renew";

// Everything that somebody taps with a bag or a scoop in their hand goes through here: hand over, on the shelf, roasted, packed, weighed. It counts
// on this device at once. It is kept, and sent when there is a signal, the oldest first. The server takes each one once.

type Without<T, K extends string> = T extends unknown ? Omit<T, K> : never;
/** What was tapped, without its number and its time. */
export type Tap = Without<WaitingTap, "id" | "ago">;

export interface KeptTap {
  readonly id: string;
  readonly shop: string;
  /** By the clock of this device. */
  readonly at: number;
  readonly tap: Tap;
  /** The server has it. It stays until the lists on the screen know it, too. */
  readonly isDone: boolean;
}
/** Something waited for a signal, and did not fit anymore when it arrived. Somebody has to look at it. */
export type Missed = {
  readonly id: string;
  readonly shop: string;
  readonly at: number;
  readonly code: string | null;
} & (
  | { readonly is: "tap"; readonly tap: Tap; readonly isLate: boolean }
  /** "We ask Dan": words to a customer that did not go out (leaves.ts). */
  | { readonly is: "words"; readonly says: string; readonly number: string | null }
);
interface Queue {
  readonly taps: readonly KeptTap[];
  readonly missed: readonly Missed[];
}
export type TapSays =
  /** It counts. */
  | { readonly is: "done" }
  /** There is no signal. It counts here, and goes out by itself. */
  | { readonly is: "waits" }
  /** It does not fit anymore, and `code` says why. */
  | { readonly is: "no"; readonly code: string | null };

/**
 * What waited when the app was closed. A tap that our server had taken goes once more: our server knows it, and only then the lists are made
 * new and the tap goes away. Otherwise it would lie over every list for ever.
 */
const before = keptValue<Queue>("taps") ?? { taps: [], missed: [] };
const queue = makeShared<Queue>({ ...before, taps: before.taps.map((t) => ({ ...t, isDone: false })) });
const change = (to: (now: Queue) => Partial<Queue>): boolean => {
  queue.set(to);
  return keep("taps", queue.now());
};
/** What this device has tapped and no list knows yet. */
export const useTaps = (): readonly KeptTap[] => queue.useNow().taps;
export const useMissed = (): readonly Missed[] => queue.useNow().missed;
export const missIt = (one: Omit<Extract<Missed, { is: "words" }>, "is">): void =>
  void change((q) => ({ missed: [...q.missed, { ...one, is: "words" }] }));
export const lookedAt = (id: string): void =>
  void change((q) => ({ missed: q.missed.filter((m) => m.id !== id) }));
/** Somebody has signed out, and the taps are sent, or lost with them. */
export const forgetTaps = (): void => void change(() => ({ taps: [], missed: [] }));
/** The same for what stands outside of the app: its widgets. */
export const keptTaps = (shop: string): readonly KeptTap[] => queue.now().taps.filter((t) => t.shop === shop);
export const unsentTaps = (): readonly KeptTap[] => queue.now().taps.filter((t) => !t.isDone);
export const hasTaps = (): boolean => unsentTaps().length > 0;
export const whenTapsChange = (then: () => void): (() => void) => queue.listen(then);

/** Who still stands in front of the button that they pressed. The others hear of a "no" on a page of its own. */
const looking = new Map<string, (says: TapSays) => void>();
const MOST = 100;

let sending: Promise<void> | null = null;
/** Sends what waits. Called after each tap, and with each pulse that got through (shop/host.tsx). */
export function sendWaiting(): Promise<void> {
  sending ??= send().finally(() => {
    sending = null;
  });
  return sending;
}
/**
 * The counter and the lists are asked again. What they know by then this device need not say itself anymore. If the signal is gone in between it goes
 * on saying it, or a bag that somebody has carried away would stand on the shelf again.
 */
async function letGo(shop: string): Promise<void> {
  const areNew = beat.now().shop === shop && (await askPulse(shop));
  if (!areNew) await renewWork();
  if (beat.now().trouble === null)
    change((q) => ({ taps: q.taps.filter((t) => !(t.isDone && t.shop === shop)) }));
}
async function send(): Promise<void> {
  for (;;) {
    const [first] = queue.now().taps.filter((t) => !t.isDone);
    if (!first) {
      const [left] = queue.now().taps;
      return left && letGo(left.shop);
    }
    const some = queue
      .now()
      .taps.filter((t) => !t.isDone && t.shop === first.shop)
      .slice(0, MOST);
    let answers: Answers;
    try {
      answers = await give(first.shop, some);
    } catch (error) {
      const isGone = error instanceof ApiError && (error.status === 401 || error.code === "not_found");
      for (const t of some) looking.get(t.id)?.(isGone ? { is: "no", code: "sign_in" } : { is: "waits" });
      return;
    }
    const byId = new Map(answers.map((a) => [a.id, a]));
    const says = (t: KeptTap) => byId.get(t.id)?.state ?? "again";
    const [done, never] = [
      some.filter((t) => ["done", "known"].includes(says(t))),
      some.filter((t) => ["late", "no"].includes(says(t))),
    ];
    const gone = new Set(never.map((t) => t.id));
    const isIn = new Set(done.map((t) => t.id));
    const unseen = never.filter((t) => !looking.has(t.id));
    // It counts, and still somebody else had handed over the same bag before, while this one waited.
    const twice = done.filter((t) => byId.get(t.id)?.code === "twice" && !looking.has(t.id));
    change((q) => ({
      taps: q.taps.filter((t) => !gone.has(t.id)).map((t) => (isIn.has(t.id) ? { ...t, isDone: true } : t)),
      missed: [
        ...q.missed,
        ...[...twice, ...unseen].map((t) => ({
          is: "tap" as const,
          id: t.id,
          shop: t.shop,
          at: t.at,
          tap: t.tap,
          code: byId.get(t.id)?.code ?? null,
          isLate: says(t) === "late",
        })),
      ],
    }));
    for (const t of done) looking.get(t.id)?.({ is: "done" });
    for (const t of never) looking.get(t.id)?.({ is: "no", code: byId.get(t.id)?.code ?? null });
    await letGo(first.shop);
    if (done.length + never.length === 0) return;
  }
}
/** Our server reads no more than this. It is too late for such a tap anyway, and then it says so. */
const LONGEST_AGO = 7 * 86_400;
export const asWaiting = (t: KeptTap): WaitingTap =>
  ({
    ...t.tap,
    id: t.id,
    ago: Math.min(LONGEST_AGO, Math.max(0, (Date.now() - t.at) / 1000)),
  }) as WaitingTap;
type Answers = AnswerOf<typeof sendTaps>["taps"];
/** One that our server cannot read must not hold back all the others behind it. Then each of them goes alone, and only this one is a "no". */
async function give(shop: string, taps: readonly KeptTap[]): Promise<Answers> {
  try {
    return (await ask(sendTaps, { params: { shop }, body: { taps: taps.map(asWaiting) } })).taps;
  } catch (error) {
    if (!(error instanceof ApiError) || error.status !== 400) throw error;
    const [first] = taps;
    if (first && taps.length === 1) return [{ id: first.id, state: "no", code: error.code }];
    const all: Answers = [];
    for (const one of taps) all.push(...(await give(shop, [one])));
    return all;
  }
}

/** So long somebody waits in front of the button. After that it counts here, and the page goes on. */
const PATIENCE = 6_000;

/** Somebody has tapped. It counts here at once, and the answer says whether it counts everywhere. */
export async function tap(shop: string, what: Tap): Promise<TapSays> {
  const one: KeptTap = { id: randomUUID(), shop, at: Date.now(), tap: what, isDone: false };
  const isKept = change((q) => ({ taps: [...q.taps, one] }));
  let says = await new Promise<TapSays>((resolve) => {
    const timer = setTimeout(() => resolve({ is: "waits" }), PATIENCE);
    looking.set(one.id, (s) => {
      clearTimeout(timer);
      resolve(s);
    });
    void sendWaiting();
  });
  looking.delete(one.id);
  // Neither our server has it nor this device. It must not look as if it had worked (rule 44).
  if (says.is === "waits" && !isKept) {
    change((q) => ({ taps: q.taps.filter((t) => t.id !== one.id) }));
    says = { is: "no", code: "no_room" };
  }
  if (says.is === "no") feel.no();
  else feel.done();
  return says;
}
