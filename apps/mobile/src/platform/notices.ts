import * as Notifications from "expo-notifications";

export type MayNotify = "yes" | "no" | "not_asked";
const stateOf = (p: Notifications.NotificationPermissionsStatus): MayNotify =>
  p.granted || p.ios?.status === Notifications.IosAuthorizationStatus.PROVISIONAL
    ? "yes"
    : p.canAskAgain && p.status === "undetermined"
      ? "not_asked"
      : "no";

export const mayNotify = async (): Promise<MayNotify> => stateOf(await Notifications.getPermissionsAsync());

/** The question of the phone. It can be asked once: after "no" only the settings of the phone change it. */
export async function askForNotices(): Promise<MayNotify> {
  const now = await mayNotify();
  if (now !== "not_asked") return now;
  return stateOf(
    await Notifications.requestPermissionsAsync({
      ios: { allowAlert: true, allowBadge: true, allowSound: true },
    }),
  );
}
