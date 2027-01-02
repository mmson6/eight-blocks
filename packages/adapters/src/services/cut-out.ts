import sharp from "sharp";

/** Small enough to look at every point in a few milliseconds, large enough to see the fold at the top of a bag. */
const LOOK_AT = 480;
/** As high as the largest bag in the app, on a screen with three points for each. */
const HEIGHT = 1000;

const at = (list: Uint8Array | Uint8ClampedArray | Int32Array, i: number): number => list[i] ?? 0;

/**
 * Finds the bag in front of a plain background and cuts it out. The background is what one reaches from the edge of the picture without
 * a jump in color: a wall that gets darker, and a soft shadow, too. Null: there is no plain background, or what is left is no bag.
 */
function bagIn(rgb: Uint8Array, w: number, h: number): Uint8Array | null {
  const light = new Int32Array(w * h);
  const blue = new Int32Array(w * h);
  const red = new Int32Array(w * h);
  for (let i = 0; i < w * h; i++) {
    const [r, g, b] = [at(rgb, i * 3), at(rgb, i * 3 + 1), at(rgb, i * 3 + 2)];
    const y = (299 * r + 587 * g + 114 * b) / 1000;
    light[i] = y;
    blue[i] = b - y;
    red[i] = r - y;
  }
  const edge: number[] = [];
  for (let x = 0; x < w; x++) edge.push(x, (h - 1) * w + x);
  for (let y = 0; y < h; y++) edge.push(y * w, y * w + w - 1);
  const middle = (list: Int32Array) => {
    const all = edge.map((i) => at(list, i)).sort((a, b) => a - b);
    return all[all.length >> 1] ?? 0;
  };
  const [midBlue, midRed, midLight] = [middle(blue), middle(red), middle(light)];
  /** The color of the wall, and not darker than a shadow on it: a black bag in its own shadow would be a part of the wall. */
  const isPlain = (i: number) =>
    Math.abs(at(blue, i) - midBlue) < 16 &&
    Math.abs(at(red, i) - midRed) < 16 &&
    at(light, i) > midLight * 0.6;
  // The bag may stand on the lower edge, and nothing else may.
  if (edge.filter(isPlain).length < edge.length * 0.9) return null;

  const outside = new Uint8Array(w * h);
  const queue = new Int32Array(w * h);
  let [head, tail] = [0, 0];
  const take = (i: number) => {
    outside[i] = 1;
    queue[tail++] = i;
  };
  for (const i of edge) if (at(outside, i) === 0 && isPlain(i)) take(i);
  while (head < tail) {
    const i = at(queue, head++);
    const x = i % w;
    for (const n of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w]) {
      if (n < 0 || n >= w * h || at(outside, n) === 1 || !isPlain(n)) continue;
      if (Math.abs(at(light, n) - at(light, i)) < 7) take(n);
    }
  }

  // The largest piece that is left is the bag. A crumb beside it is not.
  const piece = new Int32Array(w * h);
  let best = { id: 0, size: 0, left: w, right: 0, top: h, bottom: 0 };
  for (let start = 0, id = 0; start < w * h; start++) {
    if (at(outside, start) === 1 || at(piece, start) !== 0) continue;
    id += 1;
    const found = { id, size: 0, left: w, right: 0, top: h, bottom: 0 };
    head = 0;
    tail = 0;
    piece[start] = id;
    queue[tail++] = start;
    while (head < tail) {
      const i = at(queue, head++);
      const [x, y] = [i % w, Math.floor(i / w)];
      found.size += 1;
      found.left = Math.min(found.left, x);
      found.right = Math.max(found.right, x);
      found.top = Math.min(found.top, y);
      found.bottom = Math.max(found.bottom, y);
      for (const n of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w]) {
        if (n < 0 || n >= w * h || at(outside, n) === 1 || at(piece, n) !== 0) continue;
        piece[n] = id;
        queue[tail++] = n;
      }
    }
    if (found.size > best.size) best = found;
  }
  const [wide, high] = [best.right - best.left + 1, best.bottom - best.top + 1];
  const looksLikeABag =
    best.size > w * h * 0.08 &&
    best.size < w * h * 0.8 &&
    best.size > wide * high * 0.7 &&
    high > wide * 0.8 &&
    best.left > 0 &&
    best.right < w - 1 &&
    best.top > 0;
  if (!looksLikeABag) return null;
  const mask = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) mask[i] = at(piece, i) === best.id ? 255 : 0;
  return mask;
}

/** The bag alone, with nothing around it. Null: this picture cannot be cut out, and the app draws a bag instead. */
export async function cutOut(bytes: Uint8Array): Promise<Uint8Array | null> {
  try {
    const whole = await sharp(bytes)
      .removeAlpha()
      .toColourspace("srgb")
      .raw()
      .toBuffer({ resolveWithObject: true });
    const { width, height } = whole.info;
    const small = await sharp(whole.data, { raw: { width, height, channels: 3 } })
      .resize({ width: LOOK_AT, height: LOOK_AT, fit: "inside" })
      .raw()
      .toBuffer({ resolveWithObject: true });
    const mask = bagIn(small.data, small.info.width, small.info.height);
    if (!mask) return null;
    // Half a point inside of the edge, and soft: the light of the wall would stand around the bag like a halo.
    const alpha = await sharp(mask, {
      raw: { width: small.info.width, height: small.info.height, channels: 1 },
    })
      .resize(width, height, { kernel: "cubic", fit: "fill" })
      .blur(Math.max(1, (width / small.info.width) * 1.3))
      .linear(4, -680)
      .extractChannel(0)
      .raw()
      .toBuffer();
    const cut = new Uint8Array(width * height * 4);
    for (let i = 0; i < width * height; i++) {
      cut[i * 4] = at(whole.data, i * 3);
      cut[i * 4 + 1] = at(whole.data, i * 3 + 1);
      cut[i * 4 + 2] = at(whole.data, i * 3 + 2);
      cut[i * 4 + 3] = at(alpha, i);
    }
    const trimmed = await sharp(cut, { raw: { width, height, channels: 4 } })
      .trim({ background: { r: 0, g: 0, b: 0, alpha: 0 }, threshold: 1 })
      .png()
      .toBuffer();
    const data = await sharp(trimmed)
      .resize({ height: HEIGHT, withoutEnlargement: true })
      .webp({ quality: 86, alphaQuality: 90 })
      .toBuffer();
    return new Uint8Array(data);
  } catch {
    return null;
  }
}
