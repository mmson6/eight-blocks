import type { SignInEvents } from "@hereabouts/adapters";
import type { EmailSender } from "@hereabouts/core";
import { render, signInCode } from "@hereabouts/emails";
import type { Config } from "./config";

/** What follows from signing in. The code goes out at once, because somebody waits for it. */
export function makeSignInEvents({
  config,
  mailbox,
}: {
  readonly config: Config;
  readonly mailbox: EmailSender;
}): SignInEvents {
  return {
    async sendCode(to, code) {
      const mail = signInCode(code);
      const look = { webUrl: config.webUrl, postalAddress: config.postalAddress };
      await mailbox.send(
        {
          to,
          subject: mail.subject,
          template: "sign_in_code",
          replyTo: config.mail.replyTo,
          ...render(mail, look),
        },
        `code:${to}:${code}`,
      );
    },
    async joined() {},
    async signedIn() {},
  };
}
