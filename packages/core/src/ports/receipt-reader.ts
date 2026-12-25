import type { ReceiptWords } from "../use-cases/numbers/desk";

/** Reads a receipt or an invoice: who was paid, when, and how much (Web 17.3). */
export interface ReceiptReader {
  /** False: nobody has set it up. Then the owner types what the picture says. */
  readonly works: boolean;
  /** Null: it does not answer about this one. */
  read(paper: {
    readonly bytes: Uint8Array;
    readonly type: "image/jpeg" | "application/pdf";
  }): Promise<ReceiptWords | null>;
}
