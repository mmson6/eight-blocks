/** Something that one of us has to know now: a bag that could make somebody ill, money that does not add up. */
export interface AlarmCall {
  /** The same key again rings once. */
  readonly key: string;
  readonly title: string;
  readonly text: string;
  /** The page on which it can be dealt with. */
  readonly url: string;
  /** Rings day and night. Otherwise a quiet message. */
  readonly loud: boolean;
}

export interface Alarm {
  ring(call: AlarmCall): Promise<void>;
}
