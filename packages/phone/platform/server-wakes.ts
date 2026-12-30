import * as Notifications from "expo-notifications";
import * as TaskManager from "expo-task-manager";
import { Platform } from "react-native";
import { hearAnswer } from "./answers";

const TASK = "our_server";

/** What our server put into the message. Google gives each word its own place, and Apple all of them in one. */
function saidIn(data: Record<string, unknown> & { dataString?: string }): Record<string, unknown> {
  try {
    return { ...data, ...(data.dataString ? JSON.parse(data.dataString) : {}) };
  } catch {
    return data;
  }
}

/**
 * Our server has a word for the app and none for a person (`wake` and `takeBack` in packages/adapters/src/services/push.ts). The phone starts
 * the app for it without showing anything. It has to be called in the first file of an app, because no page is loaded then.
 */
export function whenOurServerWakes(handle: () => Promise<void>): void {
  TaskManager.defineTask<Notifications.NotificationTaskPayload>(TASK, async ({ data: came }) => {
    if (!came) return;
    // Android gives the button under a notice to the same place.
    if ("actionIdentifier" in came) return hearAnswer(came);
    const { wake, takeAway } = saidIn(came.data);
    // Somebody else was faster, and the notice is about nothing any more. On Android our own part does it (modules/lock-screen).
    if (typeof takeAway === "string" && Platform.OS === "ios")
      await Notifications.dismissNotificationAsync(takeAway);
    if (wake) await handle();
  });
  // A simulator and a phone without Google's services know no such messages. Then everything is right again when somebody opens the app.
  Notifications.registerTaskAsync(TASK).catch(() => undefined);
}
