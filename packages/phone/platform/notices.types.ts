export type MayNotify = "yes" | "no" | "not_asked";

/** Somebody pressed a notice, or one of the buttons under it. */
export interface Tapped {
  /** The same one is never handled twice. */
  readonly id: string;
  /** The address of its page, as on the website. */
  readonly opens: string;
  readonly kind: string;
  /** Null: the notice itself. */
  readonly button: string | null;
  readonly title: string;
  readonly body: string;
  /** What our server put into it for its buttons: which order, which question. */
  readonly data: Readonly<Record<string, string>>;
}

export interface NoticeButton {
  readonly id: string;
  readonly title: string;
  /** It counts without opening the app (answers.ts). "unlocked": only for whoever can unlock this phone. */
  readonly stays?: "yes" | "unlocked";
}

/** On Android a line in the settings of the phone, where somebody can silence it. */
export interface NoticeTopic {
  readonly id: string;
  readonly name: string;
  /** loud: it comes down over what is open. quiet: only in the list, without a sound. */
  readonly how: "loud" | "plain" | "quiet";
  /** A sound of our own, by the name of its file. */
  readonly sound?: string;
}

/** A notice that the phone shows by itself, without a server: "Remind me at 5:00 pm", the next step of a brew. */
export interface Reminder {
  /** The same id again takes the place of the first one. */
  readonly id: string;
  readonly title: string;
  readonly body: string;
  readonly at: Date;
  readonly opens: string;
  readonly kind: string;
  readonly sound?: boolean;
}

export interface PhoneAddress {
  readonly platform: "ios" | "android";
  readonly token: string;
}
