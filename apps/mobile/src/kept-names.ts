/** What this app keeps on the phone, beside what both of our apps keep there. */
declare module "@eightblocks/phone/platform/kept-value" {
  interface KeptNames {
    readonly area: true;
    readonly ask_to_pay: true;
    readonly asked_passkey: true;
    readonly bag: true;
    readonly brew_settings: true;
    readonly brewing: true;
    readonly coming_today: true;
    readonly grind: true;
    readonly invite: true;
    readonly low_bags: true;
    readonly searches: true;
    readonly seen_notices: true;
    readonly taste: true;
    readonly welcomed: true;
  }
}

export {};
