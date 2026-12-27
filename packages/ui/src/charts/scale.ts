// The arithmetic behind the axes. No drawing here.

export interface Scale {
  readonly step: number;
  readonly max: number;
  readonly ticks: readonly number[];
}

/** Round steps for an axis: 0, 500, 1,000. `n`: about how many. */
export function nice(max: number, n = 3): Scale {
  if (!(max > 0)) return { step: 1, max: 1, ticks: [0, 1] };
  const raw = max / n;
  const power = 10 ** Math.floor(Math.log10(raw));
  const q = raw / power;
  const step = (q <= 1 ? 1 : q <= 2 ? 2 : q <= 2.5 ? 2.5 : q <= 5 ? 5 : 10) * power;
  const count = Math.ceil(max / step - 1e-9);
  return { step, max: step * count, ticks: Array.from({ length: count + 1 }, (_, i) => i * step) };
}

/** The same with a part below zero, for money that can be missing. */
export function niceBothWays(min: number, max: number, n = 3): Scale & { readonly min: number } {
  const up = nice(Math.max(max, 0), n);
  if (min >= 0) return { ...up, min: 0 };
  const step = Math.max(up.step, nice(-min, n).step);
  const top = step * Math.ceil(Math.max(max, 0) / step - 1e-9);
  const low = -step * Math.ceil(-min / step - 1e-9);
  const count = Math.round((top - low) / step);
  return { step, min: low, max: top, ticks: Array.from({ length: count + 1 }, (_, i) => low + i * step) };
}

const luminance = (hex: string): number => {
  const [r = 0, g = 0, b = 0] = [1, 3, 5]
    .map((i) => Number.parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
/** Words on a color: white, or nearly black where white would be too weak to read (4.5 to 1). */
export const onColor = (hex: string): string =>
  1.05 / (luminance(hex) + 0.05) >= 4.5 ? "#FFFFFF" : "#14171A";

/** What a mark says when somebody points at it. A line may carry a color: "Eight Blocks: $120: #2F6FB5". */
export const tip = (...lines: readonly (string | null | undefined | false)[]) => ({
  "data-t": lines.filter(Boolean).join("|"),
});
