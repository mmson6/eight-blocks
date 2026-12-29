import * as Print from "expo-print";

/** One job for a printer. The size is that of the paper, in inches. */
export interface Paper {
  readonly html: string;
  readonly width: number;
  readonly height: number;
}
const POINTS = 72;

/** Opens the printing of the phone or tablet. false: nobody has printed. */
export async function print({ html, width, height }: Paper): Promise<boolean> {
  try {
    await Print.printAsync({
      html,
      width: Math.round(width * POINTS),
      height: Math.round(height * POINTS),
      orientation: width > height ? Print.Orientation.landscape : Print.Orientation.portrait,
      margins: { left: 0, top: 0, right: 0, bottom: 0 },
    });
    return true;
  } catch {
    // Somebody has closed it, or there is no printer.
    return false;
  }
}
