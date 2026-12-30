import { holdStill } from "@eightblocks/phone/kit/still";
import { useCallback, useRef, useState } from "react";
import { useShop } from "../shop/shop";
import { type Tap, tap } from "./queue";

/** Why a tap does not count, for whoever still stands in front of it. */
export function whyNot(code: string | null): string {
  switch (code) {
    case "code_wrong":
      return "That is not the code for this order. Please ask them to show it again.";
    case "too_late":
      return "That does not fit any more. Look at how it stands now.";
    case "changed_meanwhile":
      return "Somebody was faster. Look at how it stands now.";
    case "not_found":
      return "It is not here any more.";
    case "sign_in":
      return "Please sign in again.";
    case "its_me_needed":
      return "Only a person can do that. Press “It is me” first, and do it once more.";
    case "no_room":
      return "There is no signal, and this device has no room left to keep it. Delete something on it, and press it once more.";
    case "update_needed":
      return "This needs the new version of the app.";
    default:
      return "Something did not work. Please try again.";
  }
}

/** After these another button stands where the finger is: the next batch, the next person. Ticks at the packing table come fast. */
const LEADS_ON: ReadonlySet<Tap["what"]> = new Set<Tap["what"]>([
  "batch_in",
  "batch_out",
  "weigh",
  "roasted",
  "hand_over",
  "another_bag",
  "still_here",
]);

/** A button of the floor: busy for a moment, and then it counts, also without a signal. `run` says whether it does. */
export function useTap() {
  const { shop } = useShop();
  const [busy, setBusy] = useState(false);
  const [wrong, setWrong] = useState<string | null>(null);
  const isRunning = useRef(false);
  const run = useCallback(
    async (what: Tap, says: (code: string | null) => string = whyNot): Promise<boolean> => {
      if (isRunning.current) return false;
      isRunning.current = true;
      setBusy(true);
      setWrong(null);
      const answer = await tap(shop, what);
      isRunning.current = false;
      setBusy(false);
      if (answer.is !== "no") {
        if (LEADS_ON.has(what.what)) holdStill();
        return true;
      }
      setWrong(says(answer.code));
      return false;
    },
    [shop],
  );
  return { busy, wrong, run, say: setWrong };
}
export const handOver = (
  numbers: readonly string[],
  how: { readonly proof: "name" | "code" | "qr"; readonly code?: string; readonly idSeen?: boolean } = {
    proof: "name",
  },
): Tap => ({
  what: "hand_over",
  numbers: [...numbers],
  proof: how.proof,
  code: how.code ?? null,
  idSeen: how.idSeen ?? false,
});
