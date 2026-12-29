import type { MayNotify } from "./notices.types";

/** What a phone says when it is asked whether we may, in the words of `expo-notifications`. */
export interface PhoneSays {
  readonly granted: boolean;
  readonly canAskAgain: boolean;
  /** Its own word. An Android phone says "denied" also before anybody was asked. */
  readonly status?: string;
  readonly ios?: { readonly status: number } | undefined;
}
/** An iPhone may show notices quietly, without having asked (`IosAuthorizationStatus.PROVISIONAL`). */
const QUIETLY = 3;

/** What counts is whether it would still ask: an iPhone does once, an Android phone twice. */
export const mayOf = ({ granted, canAskAgain, ios }: PhoneSays): MayNotify =>
  granted || ios?.status === QUIETLY ? "yes" : canAskAgain ? "not_asked" : "no";
