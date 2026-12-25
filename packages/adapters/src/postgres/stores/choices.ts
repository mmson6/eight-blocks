import type { Choices } from "@hereabouts/core";
import type { Scoped } from "../actor";
import { asSystem } from "../roles";

export function choiceStore(trx: Scoped): Choices {
  return {
    open: (order, choice) =>
      asSystem(trx, () =>
        trx
          .insertInto("order_choice")
          .values({
            order_id: order.id,
            kind: choice.kind,
            options: JSON.stringify({ options: choice.options, offers: choice.offers ?? {} }),
            shop_says: choice.shopSays ?? null,
            default_option: choice.withoutAnswer,
            answer_by: choice.answerBy,
            created_at: choice.at,
          })
          .returning("id")
          .executeTakeFirstOrThrow(),
      ),

    asked: async (orderId) => {
      const rows = await trx
        .selectFrom("order_choice")
        .select("kind")
        .where("order_id", "=", orderId)
        .execute();
      return rows.map((r) => r.kind);
    },
  };
}
