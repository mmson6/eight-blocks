import type { ComponentType } from "react";
import { type Found, type PagePattern, pageAt } from "../where";

/** A page takes what it is about from its address, and nothing else. */
export type PageOf = ComponentType<Readonly<Record<string, string>>>;
export type Panes = Readonly<Record<PagePattern, PageOf>>;

let panes: Partial<Panes> = {};
/** What stands behind each address of where.ts. src/panes.tsx says it once, before the first page is drawn. */
export const setPanes = (all: Partial<Panes>): void => {
  panes = all;
};
export const paneOf = (address: string): (Found & { readonly Of: PageOf }) | null => {
  const found = pageAt(address);
  const Of = found && panes[found.pattern];
  return found && Of ? { ...found, Of } : null;
};
export const pageFor = (pattern: PagePattern): PageOf => {
  const Of = panes[pattern];
  if (!Of) throw new Error(`Nothing stands behind ${pattern} (src/panes.tsx)`);
  return Of;
};
