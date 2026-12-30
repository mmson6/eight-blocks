import type { HowItIs } from "./how-it-is.types";

export type { HowItIs } from "./how-it-is.types";

const FINE: HowItIs = { battery: 100, isCharging: true, volume: 0.8, goesTo: null, hasKeyboard: false };
/** A browser under test is a tablet on its cable, or what the test says. */
export const howItIs = async (): Promise<HowItIs> => ({
  ...FINE,
  ...(window as unknown as { howItIs?: Partial<HowItIs> }).howItIs,
});
export const APP_VERSION = "1.0.0";
