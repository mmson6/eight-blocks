import { type Alarm, HelperSilent } from "@eightblocks/core";

/**
 * Sends an alarm to the address of a pager service (PagerDuty, Opsgenie, ntfy, or a small function that calls a phone).
 * They all take a JSON message, and `ALARM_URL` holds the address with its key in it.
 */
export function makeWebhookAlarm(url: string): Alarm {
  return {
    async ring(call) {
      let answer: Response;
      try {
        answer = await fetch(url, {
          method: "POST",
          headers: { "content-type": "application/json", "idempotency-key": call.key },
          body: JSON.stringify({
            event_action: "trigger",
            dedup_key: call.key,
            title: call.title,
            message: call.text,
            click: call.url,
            priority: call.loud ? 5 : 3,
            payload: {
              summary: call.title,
              severity: call.loud ? "critical" : "warning",
              source: "eightblocks",
              custom_details: { text: call.text, url: call.url },
            },
          }),
          signal: AbortSignal.timeout(10_000),
        });
      } catch (error) {
        throw new HelperSilent("Alarm", { cause: error });
      }
      if (!answer.ok) throw new HelperSilent("Alarm");
    },
  };
}
