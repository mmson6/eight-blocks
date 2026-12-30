import type { Tx } from "../tx";
import { planNext, skipTurn } from "./plan";

/** Nobody can order this coffee for this roast any more. Bags that are ordered stay in it. Regular orders skip this turn, and we say why. */
export async function leaveOut(
  tx: Tx,
  roastId: string,
  productId: string,
  by: string,
  now: Date,
): Promise<void> {
  await tx.hands.leaveOut(roastId, productId, by, now);
  for (const id of await tx.hands.regularsIn(roastId, productId)) {
    const r = await tx.regulars.get(id);
    const turn = r && (await tx.regulars.openTurn(id));
    if (!r || turn?.roastId !== roastId) continue;
    await skipTurn(tx, r, turn, "sold_out", now);
    await planNext(tx, r, now);
  }
}
