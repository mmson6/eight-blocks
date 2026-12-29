import * as Notifications from "expo-notifications";
import { useEffect } from "react";
import { Platform } from "react-native";
import { mayOf } from "./may-notify";
import type { MayNotify, NoticeButton, PhoneAddress, Reminder, Tapped } from "./notices.types";

export type { MayNotify, NoticeButton, Reminder, Tapped } from "./notices.types";

export const mayNotify = async (): Promise<MayNotify> => mayOf(await Notifications.getPermissionsAsync());

/** The question of the phone, as long as it still asks. After that only its settings change it. */
export async function askForNotices(): Promise<MayNotify> {
  const now = await mayNotify();
  if (now !== "not_asked") return now;
  return mayOf(
    await Notifications.requestPermissionsAsync({
      ios: { allowAlert: true, allowBadge: true, allowSound: true },
    }),
  );
}

/** Where Apple or Google finds this phone. Null: it cannot be reached, for example in a simulator. */
export async function phoneAddress(): Promise<PhoneAddress | null> {
  try {
    const { type, data } = await Notifications.getDevicePushTokenAsync();
    return (type === "ios" || type === "android") && typeof data === "string"
      ? { platform: type, token: data }
      : null;
  } catch {
    return null;
  }
}

/**
 * Before the first notice: the buttons under each kind, and on Android a line in the settings of the phone for each topic, so that
 * somebody can silence one there.
 */
export async function prepareNotices(o: {
  readonly buttons: Readonly<Record<string, readonly NoticeButton[]>>;
  readonly topics: readonly { readonly id: string; readonly name: string; readonly loud: boolean }[];
}): Promise<void> {
  Notifications.setNotificationHandler({
    handleNotification: async ({ request: { content } }) => {
      // A message without words only wakes us (server-wakes.ts).
      const isSeen = Boolean(content.title || content.body);
      return {
        shouldShowBanner: isSeen,
        shouldShowList: isSeen,
        shouldPlaySound: isSeen,
        shouldSetBadge: false,
      };
    },
  });
  if (Platform.OS === "android")
    for (const { id, name, loud } of o.topics)
      await Notifications.setNotificationChannelAsync(id, {
        name,
        importance: loud ? Notifications.AndroidImportance.HIGH : Notifications.AndroidImportance.DEFAULT,
      });
  for (const [kind, buttons] of Object.entries(o.buttons))
    await Notifications.setNotificationCategoryAsync(
      kind,
      buttons.map(({ id, title }) => ({
        identifier: id,
        buttonTitle: title,
        options: { opensAppToForeground: true },
      })),
    );
}

const tappedOf = (r: Notifications.NotificationResponse): Tapped | null => {
  const { identifier, content } = r.notification.request;
  const { opens, kind } = (content.data ?? {}) as { opens?: unknown; kind?: unknown };
  if (typeof opens !== "string") return null;
  return {
    id: `${identifier}:${r.actionIdentifier}`,
    opens,
    kind: typeof kind === "string" ? kind : "",
    button: r.actionIdentifier === Notifications.DEFAULT_ACTION_IDENTIFIER ? null : r.actionIdentifier,
    title: content.title ?? "",
    body: content.body ?? "",
  };
};

/** The one that opened the app counts, too, and so does one that somebody presses while it is open. */
export function useTaps(handle: (tapped: Tapped) => void): void {
  const last = Notifications.useLastNotificationResponse();
  useEffect(() => {
    if (!last) return;
    const tapped = tappedOf(last);
    Notifications.clearLastNotificationResponse();
    void Notifications.dismissNotificationAsync(last.notification.request.identifier);
    if (tapped) handle(tapped);
  }, [last, handle]);
}

/** One arrives while the app is open: what it is about has changed. */
export function useArrivals(handle: (kind: string) => void): void {
  useEffect(() => {
    const listener = Notifications.addNotificationReceivedListener((n) => {
      const { kind } = (n.request.content.data ?? {}) as { kind?: unknown };
      handle(typeof kind === "string" ? kind : "");
    });
    return () => listener.remove();
  }, [handle]);
}

export async function remind(r: Reminder): Promise<void> {
  await Notifications.scheduleNotificationAsync({
    identifier: r.id,
    content: {
      title: r.title,
      body: r.body,
      data: { opens: r.opens, kind: r.kind },
      ...(r.sound === false ? {} : { sound: "default" }),
    },
    trigger: {
      type: Notifications.SchedulableTriggerInputTypes.DATE,
      date: r.at,
      channelId: "reminders",
    },
  });
}
export const forgetReminder = (id: string): Promise<void> =>
  Notifications.cancelScheduledNotificationAsync(id);
/** What this phone still wanted to say to somebody, and what it has said and nobody has opened yet. */
export const forgetNotices = (): Promise<unknown> =>
  Promise.all([
    Notifications.cancelAllScheduledNotificationsAsync(),
    Notifications.dismissAllNotificationsAsync(),
  ]);
