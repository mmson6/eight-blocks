import { getApplePass, makeGooglePass } from "@eightblocks/contracts";
import { ask } from "@eightblocks/phone/api/ask";
import { Button } from "@eightblocks/phone/kit/button";
import { isIphone } from "@eightblocks/phone/look/os";

/** A browser has no wallet. A test finds here what would have gone into it: the file for Apple, or the address for Google. */
export const hasWallet = (): boolean => true;
export async function addToWallet(number: string): Promise<boolean> {
  const params = { number };
  const taken = isIphone
    ? (await ask(getApplePass, { params })).file
    : (await ask(makeGooglePass, { params })).opens;
  (globalThis as { inWallet?: string }).inWallet = taken;
  return true;
}
export const AppleButton = ({ onPress }: { readonly onPress: () => void }) =>
  isIphone ? (
    <Button kind="dark" icon="wallet" onPress={onPress}>
      Add to Apple Wallet
    </Button>
  ) : null;
