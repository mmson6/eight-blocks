import * as Notifications from "expo-notifications";
import type { Tapped } from "./notices.types";

/** What somebody has pressed. null: no notice of ours. */
export const tappedOf = (r: Notifications.NotificationResponse): Tapped | null => {
  const { identifier, content } = r.notification.request;
  const { opens, kind, ...rest } = (content.data ?? {}) as Record<string, unknown>;
  if (typeof opens !== "string") return null;
  return {
    id: `${identifier}:${r.actionIdentifier}`,
    opens,
    kind: typeof kind === "string" ? kind : "",
    button: r.actionIdentifier === Notifications.DEFAULT_ACTION_IDENTIFIER ? null : r.actionIdentifier,
    title: content.title ?? "",
    body: content.body ?? "",
    data: Object.fromEntries(
      Object.entries(rest).filter((e): e is [string, string] => typeof e[1] === "string"),
    ),
  };
};
