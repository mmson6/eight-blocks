import type { Waiting } from "@eightblocks/contracts";
import { makeShared } from "@eightblocks/phone/api/shared";
import { keyOf } from "./rules";

const closed = makeShared<{ keys: readonly string[] }>({ keys: [] });
/** Whom somebody has closed on this device, or has looked at. The others still show them. */
export const useClosed = (): readonly string[] => closed.useNow().keys;
export const closeKey = (key: string): void =>
  closed.set(({ keys }) => ({ keys: [...keys.slice(-40), key] }));
export const close = (h: Waiting): void => closeKey(keyOf(h));
/** What somebody has said to them did not go out, so their line comes back. */
export const openAgain = (h: Waiting): void =>
  closed.set(({ keys }) => ({ keys: keys.filter((k) => k !== keyOf(h)) }));
