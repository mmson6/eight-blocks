import { requireOptionalNativeModule } from "expo";
import * as Notifications from "expo-notifications";
import type { Tapped } from "./notices.types";
import { tappedOf } from "./tapped";

// Some buttons under a notice count without opening the app: "One minute", "Later tonight". The phone starts the app behind the screen for them,
// and only the first file of the app is loaded then. No page is, so none of this may need one. On an iPhone our own part starts it
// (ios/Wakes.swift), on Android Expo does.

export interface Answers {
  /** This button is one of them. All others open the app. */
  readonly isOne: (t: Tapped) => boolean;
  /** Tells our server. It fails if that did not work. */
  readonly give: (t: Tapped) => Promise<void>;
}

const wakes = requireOptionalNativeModule<{ answered(name: string): Promise<void> }>("Wakes");
let answers: Answers | null = null;
/** The phone hands over the same one twice when the app is still awake behind the screen. */
const given = new Set<string>();

export const isAnswer = (t: Tapped): boolean => answers?.isOne(t) ?? false;

export async function hearAnswer(response: Notifications.NotificationResponse): Promise<void> {
  const t = tappedOf(response);
  if (!t || !answers?.isOne(t) || given.has(t.id)) return;
  given.add(t.id);
  // An iPhone takes the notice away by itself, Android leaves it there.
  void Notifications.dismissNotificationAsync(response.notification.request.identifier).catch(
    () => undefined,
  );
  try {
    await answers.give(t);
  } catch {
    // The notice is gone, and nobody has heard the answer. Whoever pressed it has to know. The same words are in ios/Wakes.swift.
    await Notifications.scheduleNotificationAsync({
      identifier: `lost:${t.id}`,
      content: {
        title: "Your answer did not reach us",
        body: `${t.title}. Open the app and press it there.`,
        data: { opens: t.opens, kind: t.kind },
      },
      trigger: null,
    }).catch(() => undefined);
  } finally {
    await wakes?.answered(t.id).catch(() => undefined);
  }
}

/** Has to be called in the first file of an app. */
export function hearAnswers(how: Answers): void {
  answers = how;
  Notifications.addNotificationResponseReceivedListener((r) => void hearAnswer(r));
  // The one for which the phone has started the app came before anybody could listen.
  const first = Notifications.getLastNotificationResponse();
  if (first) void hearAnswer(first);
}
