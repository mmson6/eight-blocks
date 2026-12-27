/** One letter that came to an address of ours, such as "blue-door@costs.eightblocks.market". */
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

/** What the mail company tells us. */
export type MailNews =
  /** Only that a letter is there. It is fetched later. */
  | { readonly kind: "letter"; readonly id: string; readonly to: readonly string[] }
  /** An email of ours did not arrive, or somebody called it spam. `ref` is what the company gave us for it. */
  | { readonly kind: "came_back" | "spam"; readonly ref: string };

/** Mail that comes in, and news about the mail that went out (Resend). */
export interface LetterBox {
  /** Throws `NotSigned` if the message is not from the mail company. Null: it is about something else. */
  readNews(
    body: string,
    signed: { readonly id: string; readonly at: string; readonly signature: string },
  ): Promise<MailNews | null>;
  /** Null: it is not there any more. */
  open(letterId: string): Promise<Letter | null>;
  /** Null: gone, or larger than that. */
  paper(letterId: string, paperId: string, most: number): Promise<Uint8Array | null>;
}
