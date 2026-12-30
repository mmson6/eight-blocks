import { getApplePass, makeGooglePass } from "@eightblocks/contracts";
import { ask } from "@eightblocks/phone/api/ask";
import { isIphone } from "@eightblocks/phone/look/os";
import { requireNativeModule, requireNativeView } from "expo";
import type { ComponentType } from "react";
import { Linking, type ViewProps } from "react-native";

// The two wallets (App 5.10). Apple's sheet opens inside of our app. Google's opens by itself from an address.

const apple = isIphone
  ? requireNativeModule<{ canAdd(): boolean; add(card: string): Promise<boolean> }>("Wallet")
  : null;
/** An iPad has no Wallet. */
export const hasWallet = (): boolean => apple?.canAdd() ?? true;

/** true: the card is in the wallet, or Google has taken over. */
export async function addToWallet(number: string): Promise<boolean> {
  if (apple) return apple.add((await ask(getApplePass, { params: { number } })).file);
  const { opens } = await ask(makeGooglePass, { params: { number } });
  await Linking.openURL(opens);
  return true;
}

const Native: ComponentType<ViewProps & { readonly onAdd: () => void }> | null = isIphone
  ? requireNativeView("Wallet")
  : null;
/** Apple's own button. Whoever offers a card has to use it (https://developer.apple.com/design/human-interface-guidelines/wallet). null: Android. */
export function AppleButton({ onPress }: { readonly onPress: () => void }) {
  return Native ? (
    <Native
      onAdd={onPress}
      style={{ height: 52, alignSelf: "stretch" }}
      accessibilityLabel="Add to Apple Wallet"
    />
  ) : null;
}
