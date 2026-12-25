/** Rings a phone, and a voice reads the numbers twice (Web 6.16). */
export interface PhoneCaller {
  /** False: no such service is connected. Then no page offers a call. */
  readonly ready: boolean;
  /** The same `key` again does not ring twice. */
  call(o: {
    readonly key: string;
    readonly to: string;
    readonly code: string;
    readonly shop: string;
  }): Promise<void>;
}
