import { useKept } from "@eightblocks/phone/platform/kept-value";

/** How somebody likes the timer (App 8.20). It stays on this phone. */
export interface BrewSettings {
  readonly ounces: boolean;
  readonly celsius: boolean;
  /** The screen stays on while the clock runs. */
  readonly awake: boolean;
  readonly sound: boolean;
  readonly vibrate: boolean;
}
export const USUAL_SETTINGS: BrewSettings = {
  ounces: false,
  celsius: false,
  awake: true,
  sound: true,
  vibrate: true,
};
export function useBrewSettings() {
  const [settings, set] = useKept<BrewSettings>("brew_settings", USUAL_SETTINGS);
  return { settings, change: (next: Partial<BrewSettings>) => set({ ...settings, ...next }) };
}
