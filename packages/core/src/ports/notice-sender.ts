import type { Platform } from "../use-cases/account/phones";

/** What one phone shows. What it says is put together by the worker when it is sent. */
export interface PhoneNotice {
  readonly title: string;
  readonly body: string;
  /** Which one of ours it is, for the buttons under it and for its place in the settings of the phone. */
  readonly kind: string;
  readonly topic: string;
  /** The address of its page, as on the website. */
  readonly opens: string;
  /** Notices about the same thing lie on one pile. */
  readonly pile: string;
  /** It may break a silence: "Please do not drink this one". */
  readonly urgent: boolean;
  /** A phone that was off until then does not show it any more. */
  readonly until: Date;
}

export interface NoticeSender {
  /** Without it our notices are only emails. */
  readonly ready: Readonly<Record<Platform, boolean>>;
  /**
   * The same `key` twice takes the place of the first one on the screen. `gone`: this phone does not take our notices any more,
   * because the app was removed.
   */
  send(
    phone: { readonly platform: Platform; readonly token: string },
    notice: PhoneNotice,
    key: string,
  ): Promise<{ readonly id: string | null } | "gone">;
}
