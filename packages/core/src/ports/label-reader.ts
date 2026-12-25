import type { RoastLevel } from "../catalog/taste";

/** What stands on the label of a bag, read from a photo (Web 8.12). */
export interface LabelWords {
  readonly name: string | null;
  readonly origin: string | null;
  readonly producer: string | null;
  readonly variety: string | null;
  readonly process: string | null;
  readonly roastLevel: RoastLevel | null;
  readonly notes: readonly string[];
  readonly grams: number | null;
}
export interface LabelReader {
  /** false: nobody has set it up, and the page does not offer it. */
  readonly works: boolean;
  /** null: no label in the picture. */
  read(picture: Uint8Array): Promise<LabelWords | null>;
}
