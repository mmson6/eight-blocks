import type { Paper } from "./printer";
import { knownPrinter, type PrintsOn, rememberPrinter } from "./printers";

export type { Paper } from "./printer";

/** A browser under test has no printer. It finds the same one each time. */
export async function choosePrinter(on: PrintsOn): Promise<boolean> {
  rememberPrinter(on, {
    name: on === "stickers" ? "Brother QL-1110NWB" : "Rollo X1040",
    url: "ipp://printer.example",
  });
  return true;
}
/** It keeps what would have come out of one. */
export async function print(paper: Paper): Promise<boolean> {
  if (paper.on && !knownPrinter(paper.on)) await choosePrinter(paper.on);
  const page = window as unknown as { printed?: readonly Paper[] };
  page.printed = [...(page.printed ?? []), paper];
  return true;
}
