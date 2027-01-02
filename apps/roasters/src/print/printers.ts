import { keep, keptValue, useKept } from "@eightblocks/phone/platform/kept-value";

/** What has a printer of its own: the stickers on the bags, and the labels on the boxes. */
export type PrintsOn = "stickers" | "labels";
export interface Printer {
  readonly name: string;
  readonly url: string;
}
type Printers = Readonly<Partial<Record<PrintsOn, Printer>>>;

export const knownPrinter = (on: PrintsOn): Printer | null => keptValue<Printers>("printers")?.[on] ?? null;
export const rememberPrinter = (on: PrintsOn, printer: Printer | null): void => {
  const { [on]: _, ...rest } = keptValue<Printers>("printers") ?? {};
  keep("printers", printer ? { ...rest, [on]: printer } : rest);
};
/** The printers that this device knows by now. */
export const usePrinters = (): Printers => useKept<Printers>("printers", {})[0];
