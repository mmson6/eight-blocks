import * as w from "@hereabouts/words";
import type { Mail } from "./render";

/** 5.1. The numbers stand in the subject, so nobody has to open the mail. */
export function signInCode(code: string): Mail {
  const shown = `${code.slice(0, 3)} ${code.slice(3)}`;
  return {
    subject: `${shown} is your Hereabouts code`,
    blocks: [
      { title: "Your sign-in code" },
      { code: shown },
      {
        text: "It works for 10 minutes. If you did not ask for it, ignore this email. Nobody can sign in without the code.",
      },
    ],
  };
}

/** 5.28. Once, after the first sign-in. */
export function welcome(d: {
  readonly photo: string;
  readonly coffeeUrl: string;
  readonly firstOrderCents: number | null;
}): Mail {
  return {
    subject: "Welcome to Hereabouts",
    blocks: [
      { photo: d.photo, alt: "Three coffee bags and a cup in morning light" },
      { title: "Fresh coffee, with a date on it." },
      {
        text: `Your account works at every roaster here.${
          d.firstOrderCents
            ? ` Your first order at each new one is ${w.usd(d.firstOrderCents)} off, and it comes off by itself.`
            : ""
        }`,
      },
      { button: "See coffee near you", to: d.coffeeUrl },
    ],
    why: "You get this once, because you made an account.",
  };
}

/** 5.25 */
export function newSignIn(d: {
  readonly at: string;
  readonly timeZone: string;
  readonly today: string;
  readonly device: string;
  readonly accountUrl: string;
  readonly endAllUrl: string;
}): Mail {
  return {
    subject: "New sign-in to your account",
    blocks: [
      { title: "Was this you?" },
      {
        facts: [
          ["When", w.dayAndTime(d.at, d.timeZone, d.today)],
          ["Device", d.device],
        ],
      },
      { button: "Yes, it was me", to: d.accountUrl },
      { button: "No, sign everyone out", to: d.endAllUrl, quiet: true },
    ],
  };
}
