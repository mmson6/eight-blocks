import type { ShopifyProduct } from "../catalog/import";

/** What a shop shows to everybody on a website of its own: the list of its products, and their pictures. */
export interface TheirStore {
  /** `no_store`: there is no product list at this address. `closed`: visitors need a password. */
  products(host: string): Promise<readonly ShopifyProduct[] | "no_store" | "closed">;
  /** null: it is not there, or it is too large. */
  picture(url: string): Promise<Uint8Array | null>;
}
