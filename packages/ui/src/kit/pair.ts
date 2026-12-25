import type { CSSProperties } from "react";

/** One value for every screen, or one for a phone and one for a computer (from 900 px on). */
export type Pair<T> = T | readonly [phone: T, computer: T];

const css = (v: number | string): string => (typeof v === "number" ? `${v}px` : v);

/** `pair("g", [18, 28])` is `--g: 18px; --g-c: 28px`, which kit.css reads. */
export function pair(name: string, value: Pair<number | string> | undefined): CSSProperties {
  if (value === undefined) return {};
  const [phone, computer] = Array.isArray(value) ? value : [value, undefined];
  return {
    [`--${name}`]: css(phone as number | string),
    ...(computer === undefined ? {} : { [`--${name}-c`]: css(computer) }),
  } as CSSProperties;
}
/** For counts, which have no unit. */
export function pairOfNumbers(name: string, value: Pair<number>): CSSProperties {
  const [phone, computer] = Array.isArray(value) ? value : [value, value];
  return { [`--${name}`]: phone, [`--${name}-c`]: computer } as CSSProperties;
}
export const cx = (...names: (string | false | null | undefined)[]): string =>
  names.filter(Boolean).join(" ");
