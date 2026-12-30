import { getStickers, notePrinted } from "@eightblocks/contracts";
import { ask } from "@eightblocks/phone/api/ask";
import { isIphone } from "@eightblocks/phone/look/os";
import { keep, keptValue, useKept } from "@eightblocks/phone/platform/kept-value";
import { useEffect } from "react";
import { beat } from "../shop/pulse";
import { useTablet } from "../shop/tablet";
import { type Printer, usePrinters } from "./printers";
import { printStickers, type StickerPaper } from "./stickers";

// A bag from the shelf was sold on the internet. Its sticker comes out by itself, as tickets do beside the tablets of other services (12.4).

/** Which ones have come out here. Nobody has to know more of them than an afternoon brings. */
const KEPT = "printed_sold";
const MOST = 60;

/** null: it cannot. Only an iPad prints without a question, and only on a printer that it knows. A sheet would lie around half empty. */
export function usePrinterByItself(): Printer | null {
  const { stickers } = usePrinters();
  const [paper] = useKept<StickerPaper>("sticker_paper", "roll");
  return isIphone && paper === "roll" ? (stickers ?? null) : null;
}

/** Stands once in the app. */
export function usePrintsSold(shop: string): void {
  const { pulse } = beat.useNow();
  const tablet = useTablet();
  const isOn = usePrinterByItself() !== null && tablet?.printsSold === true;
  const sold = (pulse?.toSetAside ?? []).map((b) => b.number).join();
  useEffect(() => {
    if (isOn && sold) for (const number of sold.split(",")) void printOnce(shop, number);
  }, [isOn, sold, shop]);
}

async function printOnce(shop: string, number: string): Promise<void> {
  const known = keptValue<readonly string[]>(KEPT) ?? [];
  if (known.includes(number)) return;
  // Also when the printer is off: it must not come out twice, and the page of the bag prints it, too.
  keep(KEPT, [...known, number].slice(-MOST));
  try {
    const of = await ask(getStickers, { params: { shop }, query: { order: number } });
    const isOut = await printStickers({
      shop: of.shop,
      address: of.withAddress ? of.address : null,
      bags: of.stickers.map((sticker) => ({ sticker, color: "straw" })),
      own: [],
      paper: "roll",
      used: 0,
      isByItself: true,
    });
    if (isOut) await ask(notePrinted, { params: { shop }, body: { what: "stickers" } });
  } catch {
    // The list says that the bag has to be set aside, with or without a sticker.
  }
}
