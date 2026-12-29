import type { Paper } from "./printer";

export type { Paper } from "./printer";
/** A browser under test has no printer. It keeps what would have come out of one. */
export async function print(paper: Paper): Promise<boolean> {
  const page = window as unknown as { printed?: readonly Paper[] };
  page.printed = [...(page.printed ?? []), paper];
  return true;
}
