import type { Sheet } from "../catalog/import";

/** Opens a CSV or an Excel file. */
export interface Sheets {
  /** A reason instead of a sheet: it is something else, or there is nothing in it. */
  read(bytes: Uint8Array): Promise<Sheet | "a_pdf" | "a_picture" | "not_a_sheet" | "empty">;
}
