export const PHONE = 20_000;
const [TABLET, AT_NIGHT] = [10_000, 300_000];
const HALF_AN_HOUR = 30 * 60_000;

/**
 * How long until it asks again. A tablet of the shop stands there day and night: it asks every ten seconds while the shop is open or somebody
 * works behind a closed door, and otherwise every five minutes. A phone is only open while somebody looks at it.
 */
export function pauseFor(o: {
  readonly isTablet: boolean;
  readonly isOpen: boolean;
  readonly untouched: number;
  readonly sinceNews: number;
}): number {
  if (!o.isTablet) return PHONE;
  return o.isOpen || o.untouched < HALF_AN_HOUR || o.sinceNews < HALF_AN_HOUR ? TABLET : AT_NIGHT;
}
