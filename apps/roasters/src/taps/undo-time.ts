import { UNDO_MINUTES } from "@eightblocks/core/live";
/** So long a tap can be taken back, before anybody hears of it. The same ten minutes as on our server. */
export const UNDO_MS = UNDO_MINUTES * 60_000;
