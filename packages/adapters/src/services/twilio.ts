import { HelperSilent, type PhoneCaller } from "@hereabouts/core";

export interface TwilioSettings {
  readonly account: string;
  readonly token: string;
  /** Our own number, which the shop sees on its phone. */
  readonly from: string;
}

const PATIENCE_MS = 10_000;

const spoken = (text: string): string =>
  text
    .replace(/[<>&"']/g, " ")
    .replace(/\s+/g, " ")
    .trim();

/** What the voice says: who we are, why we call, and the numbers twice, one after the other. */
export function voiceFor(shop: string, code: string): string {
  const slowly = [...code].map((d) => `${d}<break time="600ms"/>`).join("");
  const say = (words: string) => `<Say language="en-US">${words}</Say>`;
  return [
    "<Response>",
    say(`Hello. This is Hereabouts. Somebody wants to manage the page of ${spoken(shop)}.`),
    say(`If that is you, type these numbers: ${slowly}`),
    '<Pause length="1"/>',
    say(`Once more: ${slowly} If you did not ask for this, hang up. Then nothing changes.`),
    "</Response>",
  ].join("");
}

/** A machine rings the public number of a shop (Twilio Programmable Voice). */
export function makePhoneCaller(settings: TwilioSettings | null): PhoneCaller {
  return {
    ready: settings !== null,
    async call({ key, to, code, shop }) {
      if (!settings) throw new Error("No phone service is connected");
      const number = `+1${to.replace(/\D/g, "").replace(/^1(?=\d{10}$)/, "")}`;
      const answer = await fetch(
        `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(settings.account)}/Calls.json`,
        {
          method: "POST",
          headers: {
            authorization: `Basic ${Buffer.from(`${settings.account}:${settings.token}`).toString("base64")}`,
            "content-type": "application/x-www-form-urlencoded",
            "I-Twilio-Idempotency-Token": key,
          },
          body: new URLSearchParams({
            To: number,
            From: settings.from,
            Twiml: voiceFor(shop, code),
            Timeout: "40",
          }),
          signal: AbortSignal.timeout(PATIENCE_MS),
        },
      ).catch((error: unknown) => {
        throw new HelperSilent("Twilio", { cause: error });
      });
      if (answer.status >= 500 || answer.status === 429) throw new HelperSilent("Twilio");
      if (!answer.ok) throw new Error(`Twilio refused the call: ${answer.status}`);
    },
  };
}
