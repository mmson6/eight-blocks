/**
 * An address of our website that gives a file instead of a page. The phone hands it to its browser, which knows how to keep one. A test looks whether
 * every such address of a shop is in here (files.test.ts).
 */
const FILE = /\.(csv|pdf|zip|xlsx|ics)(\?|$)|\/(csv|folder|everything)(\?|$)/i;
export const isFile = (address: string): boolean => FILE.test(address);

/** "/payouts?month=4" out of a whole address of this shop. null: it is no page of it. */
export function shopPath(address: string, shop: string): string | null {
  const [, path] = new RegExp(`^https?://[^/]+/roaster/${shop}(?=[/?#]|$)([^#]*)`).exec(address) ?? [];
  return path === undefined ? null : path.startsWith("/") ? path : `/${path}`;
}
