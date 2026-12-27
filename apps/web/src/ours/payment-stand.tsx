import type { PaymentState } from "@eightblocks/contracts";
import { State } from "@eightblocks/ui";
import * as w from "@eightblocks/words";

const TONES: Readonly<Partial<Record<PaymentState, "bad" | "on" | "look">>> = {
  problem: "bad",
  new: "on",
  roasting: "look",
};
export const PaymentStand = ({ state }: { readonly state: PaymentState }) => {
  const tone = TONES[state];
  return <State {...(tone ? { tone } : {})}>{w.PAYMENT_STATES[state]}</State>;
};

/** "2: Blue Door, Cedar & Sons" */
export const shopsOf = (p: { readonly shops: readonly string[] }): string =>
  `${p.shops.length}: ${p.shops.map(w.shortShop).join(", ")}`;
