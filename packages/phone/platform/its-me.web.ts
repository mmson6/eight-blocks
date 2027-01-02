import { byOs } from "../look/os";

/** A browser has no such thing. For looking at the pages it plays a phone that knows its owner: `window.itsMe = false` says no. */
export const ownWay = async (): Promise<string | null> => byOs("Face ID", "your fingerprint");
export const isMe = async (_why: string): Promise<boolean> =>
  (globalThis as { itsMe?: boolean }).itsMe !== false;
