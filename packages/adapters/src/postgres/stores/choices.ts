import type { ChoiceOption, Choices, OpenChoice } from "@eightblocks/core";
import { sql } from "kysely";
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

    openOf: (orderId) =>
      asSystem(trx, async () => {
        const c = await trx
          .selectFrom("order_choice")
          .selectAll()
          .where("order_id", "=", orderId)
          .where("chosen", "is", null)
          .executeTakeFirst();
        return c ? openChoice(c) : null;
      }),

    last: (orderId) =>
      asSystem(trx, async () => {
        const c = await trx
          .selectFrom("order_choice")
          .select(["kind", "created_at", "chosen", "chosen_at", "options"])
          .where("order_id", "=", orderId)
          // What they wished for a box that came back was for that one. Another box has left since then, or will.
          .where(
            sql<boolean>`not (kind = 'returned' and exists (select 1 from shipment h
              where h.order_id = order_choice.order_id and h.status <> 'cancelled' and h.created_at > order_choice.created_at))`,
          )
          .orderBy("created_at", "desc")
          .limit(1)
          .executeTakeFirst();
        return c
          ? {
              kind: c.kind,
              askedAt: c.created_at,
              waitsSince: c.chosen === "wait" ? c.chosen_at : null,
              offers: offersOf(c.options),
            }
          : null;
      }),

    answer: (id, option, at) =>
      asSystem(trx, async () => {
        await trx
          .updateTable("order_choice")
          .set({ chosen: option, chosen_at: at })
          .where("id", "=", id)
          .where("chosen", "is", null)
          .execute();
      }),

    close: (orderId, how, at) =>
      asSystem(trx, async () => {
        await trx
          .updateTable("order_choice")
          .set({ chosen: how, chosen_at: at })
          .where("order_id", "=", orderId)
          .where("chosen", "is", null)
          .execute();
      }),

    change: (id, o) =>
      asSystem(trx, async () => {
        await trx
          .updateTable("order_choice")
          .set({
            options: JSON.stringify({ options: o.options, offers: o.offers }),
            ...(o.answerBy ? { answer_by: o.answerBy } : {}),
          })
          .where("id", "=", id)
          .where("chosen", "is", null)
          .execute();
      }),

    due: (now) =>
      asSystem(trx, async () => {
        const rows = await trx
          .selectFrom("order_choice")
          .select("order_id")
          .where("chosen", "is", null)
          .where("answer_by", "<=", now)
          .orderBy("answer_by")
          .limit(200)
          .execute();
        return rows.map((r) => ({ orderId: r.order_id }));
      }),
  };
}

const offersOf = (options: unknown): Record<string, string> =>
  (options as { offers?: Record<string, string> }).offers ?? {};

export function openChoice(c: {
  readonly id: string;
  readonly kind: OpenChoice["kind"];
  readonly options: unknown;
  readonly default_option: string;
  readonly answer_by: Date;
  readonly shop_says: string | null;
  readonly created_at: Date;
}): OpenChoice {
  const o = c.options as { options?: ChoiceOption[]; offers?: Record<string, string> };
  return {
    id: c.id,
    kind: c.kind,
    options: o.options ?? [],
    offers: o.offers ?? {},
    withoutAnswer: c.default_option as ChoiceOption,
    answerBy: c.answer_by,
    shopSays: c.shop_says,
    createdAt: c.created_at,
  };
}
