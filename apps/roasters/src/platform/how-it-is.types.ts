export interface HowItIs {
  /** Of a hundred. null: it does not say it. */
  readonly battery: number | null;
  readonly isCharging: boolean | null;
  /** 0 to 1. */
  readonly volume: number;
  /** "JBL Flip 6": its sound comes out there. null: its own speaker. */
  readonly goesTo: string | null;
  /** One is connected, and it can be used. */
  readonly hasKeyboard: boolean;
}
