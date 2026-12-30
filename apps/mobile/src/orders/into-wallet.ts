import type { Order } from "@eightblocks/contracts";
import { usePress } from "@eightblocks/phone/api/use-press";
import { isIphone } from "@eightblocks/phone/look/os";
import { addToWallet, hasWallet } from "../platform/wallet";

/** The pickup as a card in the wallet of this phone (App 5.10). null: it has no wallet, or there is nothing to pick up any more. */
export function useIntoWallet(o: Pick<Order, "number" | "wallet">) {
  const { busy, wrong, run } = usePress();
  const isOffered = (isIphone ? o.wallet?.apple : o.wallet?.google) === true && hasWallet();
  if (!isOffered) return null;
  return { busy, wrong, add: () => void run(async () => void (await addToWallet(o.number))) };
}
