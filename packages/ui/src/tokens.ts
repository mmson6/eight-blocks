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
  eightblocks: "#2F6FB5",
  website: "#C96A3A",
  counter: "#2E9E8A",
  wholesale: "#B98A12",
} as const;
