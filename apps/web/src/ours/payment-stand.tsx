import type { PaymentState } from "@hereabouts/contracts";
import { State } from "@hereabouts/ui";
import * as w from "@hereabouts/words";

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
