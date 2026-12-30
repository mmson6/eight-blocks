import { isIphone } from "@eightblocks/phone/look/os";
import * as Print from "expo-print";
import { knownPrinter, type PrintsOn, rememberPrinter } from "./printers";

/** One job for a printer. The size is that of the paper, in inches. */
export interface Paper {
  readonly html: string;
  readonly width: number;
  readonly height: number;
  /** Stickers and labels often have a printer of their own. Everything else goes on ordinary paper. */
  readonly on?: PrintsOn;
  /** Nobody has pressed a button, so nobody stands there who could answer a question. */
  readonly isByItself?: boolean;
}
const POINTS = 72;
/** Somebody has stopped it while it was printing. */
const STOPPED = "ERR_PRINT_INCOMPLETE";

/** Which printer this one is, from now on. false: they have closed the list. Only an iPhone or iPad can remember one. */
export async function choosePrinter(on: PrintsOn): Promise<boolean> {
  try {
    const { name, url } = await Print.selectPrinterAsync();
    rememberPrinter(on, { name, url });
    return true;
  } catch {
    return false;
  }
}

const jobOf = ({ html, width, height }: Paper): Print.PrintOptions => ({
  html,
  width: Math.round(width * POINTS),
  height: Math.round(height * POINTS),
  orientation: width > height ? Print.Orientation.landscape : Print.Orientation.portrait,
  margins: { left: 0, top: 0, right: 0, bottom: 0 },
});

/**
 * Prints. false: nobody has printed. An iPhone or iPad asks once for the printer of the stickers and once for that of the labels. After that it
 * prints without a question. Everything else, and an Android device, asks each time.
 */
export async function print(paper: Paper): Promise<boolean> {
  const job = jobOf(paper);
  if (paper.isByItself && !(isIphone && paper.on && knownPrinter(paper.on))) return false;
  if (isIphone && paper.on) {
    if (!knownPrinter(paper.on) && !(await choosePrinter(paper.on))) return false;
    const printer = knownPrinter(paper.on);
    try {
      await Print.printAsync({ ...job, ...(printer ? { printerUrl: printer.url } : {}) });
      return true;
    } catch (error) {
      if (paper.isByItself || (error as { code?: unknown }).code === STOPPED) return false;
      // It is off, or it stands in another network. They choose another one for this time.
    }
  }
  try {
    await Print.printAsync(job);
    return true;
  } catch {
    // Somebody has closed it, or there is no printer.
    return false;
  }
}
