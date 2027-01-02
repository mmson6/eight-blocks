import { makeShared } from "../api/shared";
import { isMe } from "../platform/its-me";
import { keep, useKept } from "../platform/kept-value";

/** Whether somebody has shown since the last time that it is them (App 8.21), and whether they look at another app. */
export const lock = makeShared<{ readonly isOpen: boolean; readonly isAway: boolean }>({
  isOpen: false,
  isAway: false,
});

export const useLocksApp = () => useKept("lock_app", false);
/** Nothing of the app is seen now, also not what lies in a window of its own above the lock (`OwnWindow`). */
export function useIsLocked(): boolean {
  const [locks] = useLocksApp();
  const { isOpen, isAway } = lock.useNow();
  return locks && (isAway || !isOpen);
}
/** On after a look into the camera, so nobody else turns it on or off. */
export async function setLocksApp(on: boolean): Promise<boolean> {
  if (!(await isMe(on ? "So that only you open the app" : "To open the app without asking"))) return false;
  lock.set({ isOpen: true });
  keep("lock_app", on);
  return true;
}
