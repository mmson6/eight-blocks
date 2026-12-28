import * as Haptics from "expo-haptics";

/** What the hand feels. A phone that has it switched off does nothing, and neither does one that cannot. */
const quietly = (play: Promise<void>): void => {
  play.catch(() => undefined);
};
export const feel = {
  /** Something moved a step: one more bag, another tab. */
  tick: (): void => quietly(Haptics.selectionAsync()),
  /** Something is in place: into the bag, onto the shelf. */
  done: (): void => quietly(Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)),
  /** Something did not work. */
  no: (): void => quietly(Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error)),
};
