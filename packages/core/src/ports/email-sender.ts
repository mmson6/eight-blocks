/** One finished email. What it says is put together by the worker when it is sent. */
export interface Email {
  readonly to: string;
  readonly subject: string;
  readonly html: string;
  readonly text: string;
  /** Answers go to a person. */
  readonly replyTo?: string;
  /** One of our templates, for the statistics of the mail company and for tests. */
  readonly template: string;
  /** For the "Unsubscribe" button of the mail program. Only mail that sells something has one. */
  readonly stopUrl?: string;
}

export interface EmailSender {
  /** The same `key` twice sends one email, the first one. `id` null: it went out before, and its words were a little different. */
  send(email: Email, key: string): Promise<{ readonly id: string | null }>;
}
