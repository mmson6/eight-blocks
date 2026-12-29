import { isMe, ownWay } from "@eightblocks/phone/platform/its-me";
import { keptValue, useKept } from "@eightblocks/phone/platform/kept-value";

export const useAsksToPay = () => useKept("ask_to_pay", true);
/** "Ask before paying": before a card is charged that is kept. Apple Pay and Google Pay ask themselves. */
export async function mayPay(amount: string): Promise<boolean> {
  if (keptValue<boolean>("ask_to_pay") === false) return true;
  return (await ownWay()) === null || (await isMe(`Pay ${amount}`));
}
