import type { Database } from "@hereabouts/adapters";
import { withActor } from "@hereabouts/adapters";
import type { Alarm } from "@hereabouts/core";
import type { Config } from "./config";

interface Words {
  readonly title: string;
  readonly text: string;
  readonly path: string;
  readonly loud: boolean;
}

export interface RingDeps {
  readonly alarm: Alarm;
  readonly config: Config;
  readonly database: Database;
}

/** From a row of the outbox to words for one of us (docs/JOBS_AND_MESSAGES.md, part 4). */
export const makeRingAlarm =
  ({ alarm, config, database }: RingDeps) =>
  async (about: Readonly<Record<string, string>>): Promise<void> => {
    const words = await wordsFor(database, about);
    await alarm.ring({
      key: `${about.what}:${about.reportId ?? about.stopId ?? about.refundId ?? about.checkoutId ?? ""}`,
      title: words.title,
      text: words.text,
      url: `${config.webUrl}/admin${words.path}`,
      loud: words.loud,
    });
  };

async function wordsFor(database: Database, about: Readonly<Record<string, string>>): Promise<Words> {
  switch (about.what) {
    case "safety": {
      const what = await withActor(database, { kind: "system" }, (trx) =>
        about.stopId
          ? trx
              .selectFrom("batch_stop as s")
              .innerJoin("roastery as r", "r.id", "s.roastery_id")
              .innerJoin("product as p", "p.id", "s.product_id")
              .select(["r.name as shop", "p.name as coffee"])
              .where("s.id", "=", about.stopId)
              .executeTakeFirst()
          : trx
              .selectFrom("problem_report as r")
              .innerJoin("orders as o", "o.id", "r.order_id")
              .innerJoin("roastery as x", "x.id", "o.roastery_id")
              .leftJoin("product as p", "p.id", "r.product_id")
              .select(["x.name as shop", "p.name as coffee"])
              .where("r.id", "=", about.reportId ?? "")
              .executeTakeFirst(),
      );
      return {
        title: "Nobody should drink it",
        text: `${what?.coffee ?? "A coffee"} by ${what?.shop ?? "a roastery"}. Call the customer, then the shop.`,
        path: "/problems",
        loud: true,
      };
    }
    case "refund_failed":
      return {
        title: "A refund came back",
        text: "The card is closed. Pay it another way.",
        path: "/orders",
        loud: false,
      };
    case "not_my_order":
      return {
        title: "“This is not my order”",
        text: "Somebody else typed their email. The order goes on.",
        path: "/orders",
        loud: false,
      };
    default:
      return { title: "Something needs you", text: about.what ?? "", path: "", loud: false };
  }
}
