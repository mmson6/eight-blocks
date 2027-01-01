import { appendFileSync } from "node:fs";
import type { Stage } from "./stage";

/** Everything that has left us in one world: emails, notices on phones, and what stood on lock screens. */
export const toldIn = ({ mailbox, notices }: Stage["outside"]) => ({
  mails: mailbox.sent.map(({ to, template, subject, text }) => ({ to, template, subject, text })),
  notices: [
    ...notices.shown.map(({ app, title, body, opens }) => ({ app, title, body, opens })),
    ...notices.takenBack.map(({ title }) => ({ takenBack: title })),
  ],
  lockScreens: notices.liveSaid,
});

/** SAID=file: what a test has seen is written down there, one line for each look, to compare two versions of the code (scripts/said.mjs). */
export function writeDown(key: string, look: number | string, saw: object): void {
  if (process.env.SAID) appendFileSync(process.env.SAID, `${JSON.stringify({ key, look, ...saw })}\n`);
}
