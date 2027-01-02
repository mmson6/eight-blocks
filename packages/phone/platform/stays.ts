import { isIphone } from "../look/os";
import type { NoticeButton, Tapped } from "./notices.types";

/** This button counts without opening the app. Android cannot ask for the code of the phone under a notice, so there such a one opens it. */
export const staysClosed = ({ stays }: NoticeButton): boolean =>
  stays === "yes" || (stays === "unlocked" && isIphone);

export const isOneThatStays = (
  buttons: Readonly<Record<string, readonly NoticeButton[]>>,
  { kind, button }: Pick<Tapped, "kind" | "button">,
): boolean => buttons[kind]?.some((b) => b.id === button && staysClosed(b)) ?? false;
