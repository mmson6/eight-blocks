import type { FileStore, Pictures } from "../../ports/files";
import type { UnitOfWork } from "../../ports/unit-of-work";
import { SYSTEM } from "../../shared/who";
import { oneByOne } from "../one-by-one";
import type { Tx } from "../tx";

/** Cutting one out takes a quarter of a second. So few in a round that nothing else has to wait for it. */
const A_ROUND = 10;

/**
 * The app shows the bag alone, on a field of its color. So each picture of a coffee is tried once: the bag is cut out of a plain
 * background, or it stays as it is, and the app draws a bag (docs/decisions/0030).
 */
export const makeCutOutBags =
  ({
    unit,
    files,
    pictures,
  }: {
    readonly unit: UnitOfWork<Tx>;
    readonly files: FileStore;
    readonly pictures: Pictures;
  }) =>
  async (): Promise<number> => {
    const waiting = await unit.look(SYSTEM, (tx) => tx.catalog.picturesToCut(A_ROUND));
    return oneByOne(waiting, async ({ id, key }) => {
      const bytes = await files.get(key);
      const cut = bytes && (await pictures.cutOut(bytes));
      const cutKey = cut ? key.replace(/(\.\w+)?$/, "-bag.webp") : null;
      if (cut && cutKey) await files.put({ key: cutKey, bytes: cut, type: "image/webp" });
      await unit.run(SYSTEM, (tx) => tx.catalog.triedToCut(id, cutKey));
      return 1;
    });
  };
