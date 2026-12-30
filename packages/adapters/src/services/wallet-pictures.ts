import sharp from "sharp";

/** The cup of our logo, on 96 × 96 (assets/brand/eightblocks-mark-small.svg). */
const mark = (color: string, size: number, ground?: string): Buffer =>
  Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 96 96">${
      ground ? `<rect width="96" height="96" fill="${ground}"/>` : ""
    }<g transform="${ground ? "translate(12 12) scale(.75) " : ""}translate(-3 0)"><path d="M74 38h6a10 10 0 0 1 0 20h-6" fill="none" stroke="${color}" stroke-width="11"/><rect x="12" y="18" width="60" height="60" rx="12" fill="none" stroke="${color}" stroke-width="11"/><circle cx="42" cy="48" r="14" fill="${color}"/></g></svg>`,
  );
const png = (svg: Buffer) => sharp(svg).png({ compressionLevel: 9 }).toBuffer();

const made = new Map<string, Promise<Buffer>>();
const once = (name: string, make: () => Promise<Buffer>): Promise<Buffer> => {
  const now = made.get(name) ?? make();
  made.set(name, now);
  return now;
};
/** Beside the notice on a locked phone. */
export const iconOf = (size: number): Promise<Buffer> =>
  once(`icon ${size}`, () => png(mark("#FFFFFF", size, "#2F6FB5")));
/** At the top of the card, in the color of its letters. */
export const logoOf = (color: string, size: number): Promise<Buffer> =>
  once(`logo ${color} ${size}`, () => png(mark(color, size)));

const PATIENCE_MS = 4_000;
const LARGEST = 12_000_000;
/** The bag, cut out, in a square. null: it cannot be had just now, and the card is made without it. */
export async function bagPicture(
  address: string,
  sizes: readonly number[],
): Promise<readonly Buffer[] | null> {
  try {
    const answer = await fetch(address, { signal: AbortSignal.timeout(PATIENCE_MS) });
    if (!answer.ok) return null;
    const bytes = Buffer.from(await answer.arrayBuffer());
    if (bytes.length > LARGEST) return null;
    return await Promise.all(
      sizes.map((size) =>
        sharp(bytes)
          .rotate()
          .resize(size, size, { fit: "inside" })
          .png({ compressionLevel: 9, palette: true })
          .toBuffer(),
      ),
    );
  } catch {
    return null;
  }
}
