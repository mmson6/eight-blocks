import { PHONE_TOPICS, type PhoneTopic, type Platform, SHOWN_AT_FIRST } from "@eightblocks/core";
import type { Scoped } from "./actor";

export interface OnePhone {
  readonly id: string;
  readonly platform: Platform;
  readonly token: string;
}

/** What somebody wants to see on their phones. `said`: they switched it on or off themselves. */
export async function phoneTopics(trx: Scoped, userId: string) {
  const rows = await trx
    .selectFrom("message_preference")
    .select(["topic", "enabled"])
    .where("user_id", "=", userId)
    .where("channel", "=", "push")
    .execute();
  return PHONE_TOPICS.map((topic) => {
    const said = rows.find((r) => r.topic === topic);
    return { topic, on: said?.enabled ?? SHOWN_AT_FIRST[topic], said: said !== undefined };
  });
}

/** The phones of somebody on which one of our widgets stands. */
export const phonesWithWidgets = (trx: Scoped, userId: string): Promise<OnePhone[]> =>
  trx
    .selectFrom("device")
    .select(["id", "platform", "push_token as token"])
    .where("user_id", "=", userId)
    .where("app", "=", "customer")
    .where("has_widget", "=", true)
    .execute();

/** The phones of somebody that show a notice about this. None: they said no, or they have no app. */
export async function phonesFor(trx: Scoped, userId: string, topic: PhoneTopic): Promise<OnePhone[]> {
  const wants = (await phoneTopics(trx, userId)).some((t) => t.topic === topic && t.on);
  if (!wants) return [];
  return (
    trx
      .selectFrom("device")
      .select(["id", "platform", "push_token as token"])
      .where("user_id", "=", userId)
      // What belongs to a shop goes to the app of the shop (`team-phones.ts`).
      .where("app", "=", "customer")
      .orderBy("created_at")
      .execute()
  );
}
