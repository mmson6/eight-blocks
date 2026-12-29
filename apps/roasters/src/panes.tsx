import type { ComponentType } from "react";
import { type Found, type PagePattern, pageAt } from "./where";

/** What stands behind each address of where.ts. A page takes what it is about from its address, and nothing else. */
export type PageOf = ComponentType<Readonly<Record<string, string>>>;
const PANES: Partial<Record<PagePattern, PageOf>> = {};

export const paneOf = (address: string): (Found & { readonly Of: PageOf }) | null => {
  const found = pageAt(address);
  const Of = found && PANES[found.pattern];
  return found && Of ? { ...found, Of } : null;
};
export const pageFor = (pattern: PagePattern): PageOf => {
  const Of = PANES[pattern];
  if (!Of) throw new Error(`Nothing stands behind ${pattern} (src/panes.tsx)`);
  return Of;
};
