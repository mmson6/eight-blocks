import * as w from "@hereabouts/words";
import type { Mail } from "./render";

// Emails that somebody asked for: "Tell me when" (Web 5.24 and its neighbors).

/** 5.24. Says only that it worked. The button takes it back. */
export function tellMeWhen(d: { readonly shop: string; readonly forgetUrl: string }): Mail {
  return {
    subject: `We will tell you when ${w.shortShop(d.shop)} opens`,
    blocks: [
      { title: "You are on the list." },
      {
        text: `One email, on the day ${d.shop} opens on Hereabouts. Changed your mind? Use the button and we forget you asked.`,
      },
      { button: "Do not tell me", to: d.forgetUrl, quiet: true },
    ],
  };
}
