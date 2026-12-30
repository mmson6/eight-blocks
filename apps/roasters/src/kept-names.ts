/** What this app keeps on the phone, beside what both of our apps keep there. */
declare module "@eightblocks/phone/platform/kept-value" {
  interface KeptNames {
    /** When our server has answered the last time. */
    readonly answered_at: true;
    readonly green_count: true;
    /** What reaches a customer in a few seconds, or as soon as there is a signal. */
    readonly leaving: true;
    /** Face ID before the numbers. */
    readonly lock_numbers: true;
    /** What the paper beside the roaster says, for this device that has printed it. */
    readonly printed: true;
    /** Which one takes the stickers, and which one the labels. */
    readonly printers: true;
    /** Pictures of receipts that wait for a signal. */
    readonly receipts: true;
    readonly seen_note: true;
    /** Stickers of sold bags that came out by themselves: the numbers of their orders. */
    readonly printed_sold: true;
    readonly sheet_used: true;
    readonly shop: true;
    readonly sticker_paper: true;
    readonly taps: true;
    readonly tablet: true;
    /** "This version is old": until then nobody hears it again. */
    readonly update_later: true;
    readonly unit: true;
    /** The shop at which this device works, by its name. When it is gone, a page says from where. */
    readonly was_at: true;
  }
}

export {};
