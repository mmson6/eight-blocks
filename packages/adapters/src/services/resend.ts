import { type EmailSender, HelperSilent } from "@eightblocks/core";

export interface ResendSettings {
  readonly key: string;
  /** "Eight Blocks <hello@eightblocks.market>" */
  readonly from: string;
}

/**
 * Ten calls a second are allowed, for all our programs together (https://resend.com/docs/api-reference/rate-limit). One roast can be
 * thirty emails, and an opening five hundred. Then it says how many seconds to wait, and we wait here and go on with the same email.
 */
const TRIES = 6;
const LONGEST_WAIT_S = 5;

export interface MailboxTools {
  readonly now: () => Date;
  readonly pause: (ms: number) => Promise<void>;
}
const REAL: MailboxTools = {
  now: () => new Date(),
  pause: (ms) => new Promise((later) => setTimeout(later, ms)),
};

/** What our plan allows is used up. A day there ends at midnight UTC. A month too, so it is asked again every day. */
function nextDay(now: Date): Date {
  const next = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1));
  return new Date(next.getTime() + 2 * 60_000);
}

/** Resend, over its plain HTTP API (https://resend.com/docs/api-reference/emails/send-email). */
export function makeResendMailbox(
  { key, from }: ResendSettings,
  { now, pause }: MailboxTools = REAL,
): EmailSender {
  return {
    async send(email, idempotencyKey) {
      const body = JSON.stringify({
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
      });
      for (let tries = 1; ; tries++) {
        let response: Response;
        let answer: { id?: string; name?: string };
        try {
          response = await fetch("https://api.resend.com/emails", {
            method: "POST",
            signal: AbortSignal.timeout(5_000),
            headers: {
              authorization: `Bearer ${key}`,
              "content-type": "application/json",
              "idempotency-key": idempotencyKey.slice(0, 256),
            },
            body,
          });
          if (response.status >= 500) throw new Error(`${response.status}`);
          answer = (await response.json()) as { id?: string; name?: string };
        } catch (error) {
          throw new HelperSilent("Resend", { cause: error });
        }
        if (response.status === 429) {
          if (/quota/.test(answer.name ?? "")) throw new HelperSilent("Resend", { until: nextDay(now()) });
          if (tries >= TRIES) throw new HelperSilent("Resend");
          const said = Number(response.headers.get("retry-after"));
          const seconds = Number.isFinite(said) && said > 0 ? Math.min(said, LONGEST_WAIT_S) : 1;
          await pause(seconds * 1000);
          continue;
        }
        if (response.status === 409) {
          // The first one is still on its way through their house.
          if (answer.name === "concurrent_idempotent_requests") throw new HelperSilent("Resend");
          // It went out before, and we never heard so. A date or a link in it is another one by now
          // (https://resend.com/docs/dashboard/emails/idempotency-keys).
          if (answer.name === "invalid_idempotent_request") return { id: null };
        }
        if (!response.ok || !answer.id) {
          // The address itself stays out of the message: it would end up in a log.
          throw new Error(`Resend refused "${email.template}": ${response.status} ${answer.name ?? ""}`);
        }
        return { id: answer.id };
      }
    },
  };
}
