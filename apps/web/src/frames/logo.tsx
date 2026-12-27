/** How wide the drawing is. It is 531 by 96, and with another logo this is the one place that changes. */
export const logoWidth = (height: number): number => Math.round((height * 531) / 96);

/** Our name as a picture. The wordmark is outlined artwork: never type it in a font (docs/DESIGN.md). */
export const LogoPicture = ({
  height = 26,
  onDark = false,
  alt = "Eight Blocks",
}: {
  readonly height?: number;
  readonly onDark?: boolean;
  /** Empty when the link around it has a name of its own. */
  readonly alt?: string;
}) => (
  <img
    src={onDark ? "/eightblocks-logo-horizontal-white.svg" : "/eightblocks-logo-horizontal.svg"}
    alt={alt}
    width={logoWidth(height)}
    height={height}
  />
);
