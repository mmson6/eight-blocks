import { makeShared } from "../api/shared";
import { isMe, ownWay } from "../platform/its-me";
import { keep, keptValue, useKept } from "../platform/kept-value";

/** Whether somebody has shown since the last time that it is them (App 8.21). */
export const lock = makeShared<{ readonly isOpen: boolean }>({ isOpen: false });

export const useLocksApp = () => useKept("lock_app", false);
/** On after a look into the camera, so nobody else turns it on or off. */
export async function setLocksApp(on: boolean): Promise<boolean> {
  if (!(await isMe(on ? "So that only you open the app" : "To open the app without asking"))) return false;
  lock.set({ isOpen: true });
  keep("lock_app", on);
  return true;
}

export const useAsksToPay = () => useKept("ask_to_pay", true);
/** "Ask before paying": before a card is charged that is kept. Apple Pay and Google Pay ask themselves. */
export async function mayPay(amount: string): Promise<boolean> {
  if (keptValue<boolean>("ask_to_pay") === false) return true;
  return (await ownWay()) === null || (await isMe(`Pay ${amount}`));
}
