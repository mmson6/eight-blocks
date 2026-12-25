import { encode } from "uqr";

/** A code for a camera, drawn in the page: nothing is loaded, and it prints sharp at any size. */
export function Qr({
  text,
  label,
  size: width = 220,
}: {
  readonly text: string;
  readonly label: string;
  readonly size?: number;
}) {
  const { data, size } = encode(text, { ecc: "M", border: 0 });
  const cells = data.flatMap((row, y) => row.flatMap((on, x) => (on ? [`M${x} ${y}h1v1h-1z`] : [])));
  return (
    <svg
      viewBox={`-2 -2 ${size + 4} ${size + 4}`}
      width={width}
      height={width}
      role="img"
      aria-label={label}
      shapeRendering="crispEdges"
    >
      <rect x={-2} y={-2} width={size + 4} height={size + 4} fill="#fff" />
      <path d={cells.join("")} fill="#1E2226" />
    </svg>
  );
}
