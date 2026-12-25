/** The same tokens as tokens.css, for code that needs the values (charts, emails, tests). */
export const color = {
  bg: "#FFFFFF",
  surface: "#F5F3EF",
  surfaceAlt: "#ECE9E3",
  border: "#E3E0DA",
  borderStrong: "#B9B4AA",
  ink: "#1E2226",
  inkMuted: "#5B6168",
  accent: "#2F6FB5",
  accentHover: "#245A96",
  onAccent: "#FFFFFF",
  error: "#A8321F",
  errorTint: "#FBEEEB",
  warning: "#7A4E00",
  warningTint: "#FBF3E0",
  // On the dark side of our own pages.
  onInk: "#FFFFFF",
  onInkMuted: "#A9B0B7",
  onInkLine: "#3A4047",
  onInkAccent: "#8DBBEE",
} as const;

/** A place a roastery sells at keeps its color in every chart, and the color means nothing else. */
export const placeColor = {
  hereabouts: "#2F6FB5",
  website: "#C96A3A",
  counter: "#2E9E8A",
  wholesale: "#B98A12",
} as const;

export type ColorToken = keyof typeof color;

/** camelCase token name → the CSS custom property that carries it. */
export function cssVar(token: ColorToken): string {
  return `--color-${token.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}`;
}

/** WCAG 2 contrast ratio between two hex colors, 1 to 21. */
export function contrastRatio(a: string, b: string): number {
  const [l1, l2] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (l1 + 0.05) / (l2 + 0.05);
}

function luminance(hex: string): number {
  const n = Number.parseInt(hex.replace("#", ""), 16);
  const channel = (v: number) => {
    const s = v / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel((n >> 16) & 255) + 0.7152 * channel((n >> 8) & 255) + 0.0722 * channel(n & 255);
}
