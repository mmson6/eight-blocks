/** What this app keeps on the phone, beside what both of our apps keep there. */
declare module "@eightblocks/phone/platform/kept-value" {
  interface KeptNames {
    readonly green_count: true;
    readonly later_tonight: true;
    /** Face ID before the numbers. */
    readonly lock_numbers: true;
    /** Which one takes the stickers, and which one the labels. */
    readonly printers: true;
    readonly seen_note: true;
    readonly sheet_used: true;
    readonly shop: true;
    readonly sticker_paper: true;
    readonly taps: true;
    readonly tablet: true;
    readonly unit: true;
  }
}

export {};
