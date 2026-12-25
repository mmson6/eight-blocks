import { color, placeColor } from "../tokens";

// Blue is what stays with the owner, warm gray is what goes out. The four colors of the places mean nothing else.
export const KEEP = color.accent;
export const REST = "#CFC9BF";
export const SOFT = "#DCE8F5";
export const OUT = ["#5E564E", "#7B7369", "#9D958A", "#B7B0A5"] as const;
export const BASE = color.borderStrong;
export const GRID = color.surfaceAlt;
/** Darker is more. */
export const RAMP = ["#EAF1F9", "#D3E2F4", "#B4CFEC", "#8FB7E1", "#6499CF", "#3A75B3", "#245A96"] as const;
export { placeColor };
