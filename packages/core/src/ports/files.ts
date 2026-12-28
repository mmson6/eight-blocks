/** Where pictures and papers lie (Cloudflare R2). Everything under "private/" opens only with a link that runs out. */
export interface FileStore {
  put(file: { readonly key: string; readonly bytes: Uint8Array; readonly type: string }): Promise<void>;
  /** An address for the browser. A private file: for an hour. */
  link(key: string): Promise<string>;
  /** null: it is not there any more. */
  get(key: string): Promise<Uint8Array | null>;
  remove(keys: readonly string[]): Promise<void>;
}

export interface Picture {
  readonly bytes: Uint8Array;
  readonly type: "image/jpeg";
  readonly width: number;
  readonly height: number;
}

/** Makes a clean picture out of what a phone sent: upright, not too large, and without the place where it was taken. */
export interface Pictures {
  /** null: it is not a picture that we can open. */
  clean(bytes: Uint8Array): Promise<Picture | null>;
  /** The bag alone, on nothing, as WebP. null: it does not stand before a plain background. */
  cutOut(bytes: Uint8Array): Promise<Uint8Array | null>;
}

export const PRIVATE = "private/";
