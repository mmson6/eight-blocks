import type { ShelfBag } from "@eightblocks/contracts";

/** The bag that somebody just finished. It is not on the shelf any more, and the sheet still says what was in it (App 6.15). */
let last: ShelfBag | null = null;
export const keepFinished = (bag: ShelfBag): void => {
  last = bag;
};
export const finishedBag = (id: string | undefined): ShelfBag | null => (last?.id === id ? last : null);
