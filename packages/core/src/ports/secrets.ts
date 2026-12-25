/** Chance and fingerprints. The real one uses the operating system, the fake counts. */
export interface Secrets {
  /** A long word nobody can guess, for a link in an email. */
  token(): string;
  /** Numbers for a person to type, such as "482913". */
  code(digits: number): string;
  /** The same text gives the same fingerprint, and nobody gets the text back from it. */
  fingerprint(text: string): string;
  /** The text with our signature, for a link that never runs out. Everybody can read it, nobody can write one. */
  sign(text: string): string;
  /** null: we did not write this. */
  readSigned(signed: string): string | null;
}
