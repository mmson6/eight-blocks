import { type EmailSender, NOBODYS_INBOX } from "@eightblocks/core";
import type { Config } from "../config";

/**
 * Some addresses belong to nobody: those of the made-up people in the shop for trying, and the two of the people at Apple and Google who try our
 * apps (docs/decisions/0041). A letter there would only come back, and too many of those make a mail company distrust all of ours.
 */
export const toSomebody = (mailbox: EmailSender, { appReview }: Pick<Config, "appReview">): EmailSender => ({
  ...mailbox,
  send: async (mail, key) => {
    const to = mail.to.toLowerCase();
    if (to.endsWith(NOBODYS_INBOX) || appReview?.people.some((p) => p.email === to)) return { id: null };
    return mailbox.send(mail, key);
  },
});
