import type { SVGProps } from "react";

export interface LogoMarkProps extends Omit<SVGProps<SVGSVGElement>, "color"> {
  /** Rendered width and height in px. */
  size?: number;
  /** Blue, ink, or white only (docs/DESIGN.md). */
  tone?: "accent" | "ink" | "white";
  /** Leave empty when the mark sits next to the wordmark, so it is not read twice. */
  title?: string;
}

const TONE = {
  accent: "var(--color-accent)",
  ink: "var(--color-ink)",
  white: "#FFFFFF",
} as const;

/**
 * The Hereabouts mark: a cup seen from above that also reads as a "you are here" marker.
 * Geometry is fixed in docs/DESIGN.md. At 24px and below the strokes get thicker.
 */
export function LogoMark({ size = 32, tone = "accent", title, ...rest }: LogoMarkProps) {
  const small = size <= 24;
  const stroke = small ? 11 : 8;
  const disc = small ? 14 : 16;
  const fill = TONE[tone];

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 96 96"
      width={size}
      height={size}
      role={title ? "img" : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
      {...rest}
    >
      <g transform="translate(-3 0)">
        <path
          d="M72 38h8a10 10 0 0 1 0 20h-8"
          fill="none"
          stroke={fill}
          strokeWidth={stroke}
          strokeLinecap="round"
        />
        <circle cx="42" cy="48" r="30" fill="none" stroke={fill} strokeWidth={stroke} />
        <circle cx="42" cy="48" r={disc} fill={fill} />
      </g>
    </svg>
  );
}
