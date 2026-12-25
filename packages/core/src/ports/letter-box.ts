/** One letter that came to an address of ours, such as "blue-door@costs.hereabouts.coffee". */
export interface Letter {
  /** The name of whoever sent it, else the address. */
  readonly from: string;
  readonly address: string;
  readonly papers: readonly {
    readonly id: string;
    readonly name: string;
    /** As the sender says: "application/pdf". What it is, its bytes say. */
    readonly type: string;
    readonly size: number;
    /** A picture inside the text, such as a logo. */
    readonly isInline: boolean;
  }[];
}

/** Mail that comes in (Resend). A message says only that a letter is there. The letter is fetched later. */
export interface LetterBox {
  /**
   * Which letter came, and to whom. Throws `NotSigned` if the message is not from the mail company. Null: it is about
   * something else.
   */
  readNews(
    body: string,
    signed: { readonly id: string; readonly at: string; readonly signature: string },
  ): Promise<{ readonly id: string; readonly to: readonly string[] } | null>;
  /** Null: it is not there any more. */
  open(letterId: string): Promise<Letter | null>;
  /** Null: gone, or larger than that. */
  paper(letterId: string, paperId: string, most: number): Promise<Uint8Array | null>;
}
