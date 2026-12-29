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
  /** "rings": half a minute long, because somebody waits. Without a word it sounds once. */
  readonly sound?: "rings" | "once" | "none";
  /** What the buttons under it need. */
  readonly data?: Readonly<Record<string, string>>;
}

/** Apple and Google know each of our two apps by a name of its own. */
export type AppName = "customer" | "roaster";
export interface OnePhoneToTell {
  readonly platform: Platform;
  readonly token: string;
  readonly app?: AppName;
}

export interface NoticeSender {
  /** Without it our notices are only emails. */
  readonly ready: Readonly<Record<Platform, boolean>>;
  /**
   * The same `key` twice takes the place of the first one on the screen. `gone`: this phone does not take our notices any more,
   * because the app was removed.
   */
  send(
    phone: OnePhoneToTell,
    notice: PhoneNotice,
    key: string,
  ): Promise<{ readonly id: string | null } | "gone">;
  /**
   * Somebody has answered it on another device, or it is not true any more. Android takes it away. An iPhone does so when it lets our app run,
   * and until then these words stand in its place, without a sound.
   */
  takeBack(
    phone: OnePhoneToTell,
    instead: { readonly title: string; readonly body: string; readonly kind: string; readonly opens: string },
    key: string,
  ): Promise<{ readonly id: string | null } | "gone">;
}
