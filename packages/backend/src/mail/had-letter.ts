import type { MailContext } from "./mail-room";

/** What we had announced does not come. Only whoever had the letter about it hears that, and who had it is known long enough (`mayBegin` in core). */
export async function hadLetter({ trx }: MailContext, key: string, to?: string): Promise<boolean> {
  let sent = trx.selectFrom("message_sent").select("id").where("dedupe_key", "=", key);
  if (to) sent = sent.where("recipient", "=", to);
  return (await sent.limit(1).executeTakeFirst()) !== undefined;
}
