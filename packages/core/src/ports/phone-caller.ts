/** Rings a phone, and a voice reads the numbers twice (Web 6.16). */
export interface PhoneCaller {
  /** False: no such service is connected. Then no page offers a call. */
  readonly ready: boolean;
  /** After a silence nobody knows whether it rang. So it may ring once more, and has to say the same numbers. */
  call(o: { readonly to: string; readonly code: string; readonly shop: string }): Promise<void>;
}
