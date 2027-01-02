import type { Secrets } from "@eightblocks/core";
import type { Scoped } from "../actor";
import { asSystem } from "../roles";

/** Its bag is still to come, or it lies on the shelf. */
const STANDS = ["draft", "placed", "scheduled", "roasted", "ready", "expired"] as const;
const TRIES = 20;

/**
 * Four numbers for a pickup that no other open order of this shop has. With forty bags on a shelf, two would have the same ones in one week of
 * thirteen, and somebody would go home with a stranger's bag. Where thousands of orders are open some may still be the same: the app asks for the name.
 */
export async function freeCode(trx: Scoped, secrets: Pick<Secrets, "code">, shopId: string): Promise<string> {
  let code = secrets.code(4);
  for (let i = 1; i < TRIES && (await isTaken(trx, shopId, code)); i++) code = secrets.code(4);
  return code;
}
const isTaken = (trx: Scoped, shopId: string, code: string): Promise<boolean> =>
  // Whoever buys here may not see the orders of others.
  asSystem(trx, async () =>
    Boolean(
      await trx
        .selectFrom("orders")
        .select("id")
        .where("roastery_id", "=", shopId)
        .where("status", "in", [...STANDS])
        .where("pickup_code", "=", code)
        .limit(1)
        .executeTakeFirst(),
    ),
  );
