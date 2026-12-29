import { type AnswerOf, keepCard, listCards } from "@eightblocks/contracts";
import { ask, newKey, wentWrong } from "@eightblocks/phone/api/ask";
import { renew, useAsk } from "@eightblocks/phone/api/query";
import { useMe } from "@eightblocks/phone/me/me";
import { feel } from "@eightblocks/phone/platform/feel";
import { useState } from "react";
import { whyDeclined } from "../checkout/why";
import { usePaying } from "../platform/pay";

export type KeptCard = AnswerOf<typeof listCards>["cards"][number];
/** "Visa 6411" */
export const cardName = (c: { readonly brand: string; readonly last4: string }): string =>
  `${c.brand.charAt(0).toUpperCase()}${c.brand.slice(1)} ${c.last4}`;

export const useCards = () => useAsk(listCards, {}, { when: Boolean(useMe()) });

/** A card that somebody keeps without paying now. Stripe asks for it, and we never see its number. */
export function useNewCard() {
  const me = useMe();
  const [busy, setBusy] = useState(false);
  const [wrong, setWrong] = useState<string | null>(null);
  const paying = usePaying({
    totalCents: 0,
    name: me?.name ?? "",
    email: me?.email ?? "",
    // They have come to add one, so the ones that they keep do not stand there.
    hasAccount: false,
    again: "keep",
  });
  /** Its number at Stripe. Null: they closed the sheet, or it did not work, and `wrong` says why. */
  const add = async (): Promise<string | null> => {
    if (busy) return null;
    setWrong(null);
    if (paying.state === "failed") {
      paying.retry();
      setWrong("The card fields did not load. Please try again.");
      return null;
    }
    if (!(await paying.choose())) return null;
    setBusy(true);
    let id: string | null = null;
    let why: string | null = null;
    try {
      const before = (await ask(listCards, {})).cards.map((c) => c.id);
      const how = await paying.confirm(async (cardToken) => {
        try {
          const answer = await ask(keepCard, { body: { cardToken } }, { key: newKey() });
          if (answer.status === "declined") {
            why = whyDeclined(answer.because, false);
            return { no: "Your bank said no." };
          }
          if (answer.status === "bank_asks") return { secret: answer.browserSecret, asks: true };
          id = answer.cardId;
          return { secret: answer.browserSecret ?? "" };
        } catch (error) {
          why = wentWrong(error);
          return { no: "The card was not kept." };
        }
      }, 0);
      if (how === "failed") why = "That did not work. Please try it once more.";
      if (how === "refused") why ??= "Your bank could not confirm that it is you.";
      // The bank asked its owner. Only the list knows what became of it.
      if (how === "served" && id === null && why === null)
        id = (await ask(listCards, {})).cards.find((c) => !before.includes(c.id))?.id ?? null;
      await renew(listCards);
    } catch (error) {
      why = wentWrong(error);
    } finally {
      setBusy(false);
    }
    if (why) feel.no();
    setWrong(why);
    return id;
  };
  return { add, busy, wrong };
}
