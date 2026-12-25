import { type EmailSender, HelperSilent } from "@hereabouts/core";

export interface ResendSettings {
  readonly key: string;
  /** "Hereabouts <hello@hereabouts.coffee>" */
  readonly from: string;
}

/** Resend, over its plain HTTP API (https://resend.com/docs/api-reference/emails/send-email). */
export function makeResendMailbox({ key, from }: ResendSettings): EmailSender {
  return {
    async send(email, idempotencyKey) {
      let response: Response;
      try {
        response = await fetch("https://api.resend.com/emails", {
          method: "POST",
          signal: AbortSignal.timeout(5_000),
          headers: {
            authorization: `Bearer ${key}`,
            "content-type": "application/json",
            "idempotency-key": idempotencyKey.slice(0, 256),
          },
          body: JSON.stringify({
            from,
            to: [email.to],
            subject: email.subject,
            html: email.html,
            text: email.text,
            ...(email.replyTo ? { reply_to: email.replyTo } : {}),
            ...(email.stopUrl
              ? {
                  headers: {
                    "List-Unsubscribe": `<${email.stopUrl}>`,
                    "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
                  },
                }
              : {}),
            tags: [{ name: "template", value: email.template }],
          }),
        });
      } catch (error) {
        throw new HelperSilent("Resend", { cause: error });
      }
      if (response.status === 429 || response.status >= 500) throw new HelperSilent("Resend");
      const answer = (await response.json()) as { id?: string; name?: string };
      if (!response.ok || !answer.id) {
        // The address itself stays out of the message: it would end up in a log.
        throw new Error(`Resend refused "${email.template}": ${response.status} ${answer.name ?? ""}`);
      }
      return { id: answer.id };
    },
  };
}
