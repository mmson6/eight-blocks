import { useEffect } from "react";
import { byOs, fromAddress } from "../look/os";
import type { MayNotify, NoticeButton, PhoneAddress, Reminder, Tapped } from "./notices.types";

export type { MayNotify, NoticeButton, Reminder, Tapped } from "./notices.types";

/**
 * A browser gets no notices of the app. `?notices=yes|no` shows the pages that depend on it, and the tests press one that they made up
 * themselves: `window.tapNotice({ opens, kind, button })`.
 */
let now: MayNotify = (fromAddress("notices") as MayNotify | null) ?? "not_asked";
export const mayNotify = async (): Promise<MayNotify> => now;
export const askForNotices = async (): Promise<MayNotify> => {
  if (now === "not_asked") now = "yes";
  return now;
};
export const phoneAddress = async (): Promise<PhoneAddress | null> => ({
  platform: byOs("ios", "android"),
  token: "a-browser-that-looks-like-a-phone",
});

export const prepareNotices = async (_: {
  readonly buttons: Readonly<Record<string, readonly NoticeButton[]>>;
  readonly topics: readonly { readonly id: string; readonly name: string; readonly loud: boolean }[];
}): Promise<void> => undefined;

interface ForTests {
  tapNotice?: (tapped: Tapped) => void;
  reminders?: Reminder[];
}
const page = globalThis as unknown as ForTests;

export function useTaps(handle: (tapped: Tapped) => void): void {
  useEffect(() => {
    page.tapNotice = handle;
  }, [handle]);
}
export function useArrivals(_: (kind: string) => void): void {}

/** What a phone would show later. A test reads it. */
export async function remind(r: Reminder): Promise<void> {
  page.reminders = [...(page.reminders ?? []).filter((x) => x.id !== r.id), r];
}
export async function forgetReminder(id: string): Promise<void> {
  page.reminders = (page.reminders ?? []).filter((x) => x.id !== id);
}
export async function forgetNotices(): Promise<void> {
  page.reminders = [];
}
