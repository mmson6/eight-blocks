import { CODE_MINUTES, ITS_ME_MINUTES, TAKE_EMAIL_BACK_DAYS } from "@eightblocks/core/live";
import * as w from "@eightblocks/words";
import type { Mail } from "./render";

/** 5.1. The numbers stand in the subject, so nobody has to open the mail. */
export function signInCode(code: string): Mail {
  const shown = `${code.slice(0, 3)} ${code.slice(3)}`;
  return {
    subject: `${shown} is your Eight Blocks code`,
    blocks: [
      { title: "Your sign-in code" },
      { code: shown },
      {
        text: `It works for ${CODE_MINUTES} minutes. If you did not ask for it, ignore this email. Nobody can sign in without the code.`,
      },
    ],
  };
}

/** 5.1, for somebody who is signed in and wants to use another address from now on (Web 4.3). */
export function newEmailCode(code: string): Mail {
  const shown = `${code.slice(0, 3)} ${code.slice(3)}`;
  return {
    subject: `${shown} is your Eight Blocks code`,
    blocks: [
      { title: "Use this address from now on" },
      { code: shown },
      {
        text: `Type it on the page you have open. It works for ${CODE_MINUTES} minutes. If you did not ask for it, ignore this email and nothing changes.`,
      },
    ],
  };
}

/** Somebody at the tablet of a shop has said "It is me", and has no phone there (roasters 12.8). */
export function isItYou(d: { readonly code: string; readonly device: string; readonly shop: string }): Mail {
  const shown = `${d.code.slice(0, 3)} ${d.code.slice(3)}`;
  return {
    subject: `${shown} is your code for the ${d.device} at ${d.shop}`,
    blocks: [
      { title: `Is it you, at ${d.shop}?` },
      { code: shown },
      {
        text: `Type it on the ${d.device}. Then it shows what you can see, for ${w.minutesLong(ITS_ME_MINUTES)}. If you are not there right now, ignore this email and tell your team: somebody has tapped your name.`,
      },
    ],
  };
}

/** A page that does not open on a device of the shop (roasters 12.17). `what`: a sign-in at another company, or a file with amounts. */
export function goOnHere(d: {
  readonly what: "page" | "file";
  readonly device: string;
  readonly shop: string;
  readonly url: string;
}): Mail {
  const isFile = d.what === "file";
  return {
    subject: isFile ? `Your file from ${d.shop}` : `Go on here, and not on the ${d.device} at ${d.shop}`,
    blocks: [
      { title: isFile ? "Your file is here." : "Go on here." },
      {
        text: isFile
          ? `You wanted it on the ${d.device} at ${d.shop}. It has amounts in it, and everybody in the shop uses that ${d.device}.`
          : `You opened a page on the ${d.device} at ${d.shop}. Its next step wants you to sign in at another company, and there the next person could go on with that sign-in.`,
      },
      { button: isFile ? "Get the file" : "Open the page", to: d.url },
      { text: "If this was not you, tell your team: somebody has tapped your name.", quiet: true },
    ],
  };
}

/** 5.44. To the old address, which can take the account back for seven days. */
export function emailChanged(d: { readonly to: string; readonly backUrl: string }): Mail {
  return {
    subject: "Your email changed",
    blocks: [
      { title: "Your email changed." },
      {
        text: `Your account now uses ${d.to}. If this was not you, press the button within ${TAKE_EMAIL_BACK_DAYS} days and we change it back.`,
      },
      { button: "Change it back", to: d.backUrl, quiet: true },
    ],
  };
}

/** The file is made when the button is pressed, and only for whoever is signed in as this person (Web 4.3). */
export function copyOfData(d: { readonly url: string; readonly until: string }): Mail {
  return {
    subject: "The copy of your data is ready",
    blocks: [
      { title: "Here is your data." },
      {
        text: `Your orders, addresses, notes and settings, as spreadsheets in one file. The button works until ${d.until}, and only while you are signed in.`,
      },
      { button: "Download it", to: d.url },
    ],
    why: "You asked for a copy in your account.",
  };
}

/** 5.23. The last email somebody gets from us. */
export const accountDeleted = (): Mail => ({
  subject: "Your account is deleted",
  blocks: [
    { title: "Your account is deleted." },
    {
      text: "We removed your name, email, addresses, and saved cards. Only the amounts of your orders stay, without your name, because tax law wants them. You can come back any time.",
    },
  ],
});

/** 5.28. Once, after the first sign-in. */
export function welcome(d: {
  readonly photo: string;
  readonly coffeeUrl: string;
  readonly firstOrderCents: number | null;
}): Mail {
  return {
    subject: "Welcome to Eight Blocks",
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

/** Like 5.25: whoever did not do it has to hear of it. */
export const passkeyAdded = (d: {
  readonly at: string;
  readonly timeZone: string;
  readonly today: string;
  /** "iPhone", "Chrome on a Mac" */
  readonly name: string;
  readonly accountUrl: string;
  readonly endAllUrl: string;
}): Mail => ({
  subject: "A new passkey for your account",
  blocks: [
    { title: "Was this you?" },
    {
      text: "Somebody has saved a passkey for your account. Whoever has that device signs in without a code from now on.",
    },
    {
      facts: [
        ["When", w.dayAndTime(d.at, d.timeZone, d.today)],
        ["Made on", d.name],
      ],
    },
    { button: "Yes, it was me", to: d.accountUrl },
    { button: "No, sign everyone out", to: d.endAllUrl, quiet: true },
    { small: "The second button removes the passkey, too." },
  ],
});

/** 5.27, with other words. 30 days before our terms or our privacy page change, to everybody with an account. */
export const termsChange = (d: {
  readonly startsOn: string;
  readonly changes: readonly string[];
  readonly termsUrl: string;
  readonly accountUrl: string;
}): Mail => ({
  subject: `Our terms change on ${w.monthDay(d.startsOn)}`,
  blocks: [
    { title: d.changes.length === 1 ? "One thing is different." : "This is different." },
    ...d.changes.map((text) => ({ text: d.changes.length === 1 ? text : `• ${text}` })),
    { text: "What you have ordered keeps the terms of its day. You do not have to do anything." },
    { button: "Read our terms", to: d.termsUrl },
    { small: `Not for you? You can [close your account](${d.accountUrl}) at any time.` },
  ],
  why: "You get this because you have an account.",
});

/** We took the change back before its first day. */
export const termsStay = (d: { readonly startsOn: string }): Mail => ({
  subject: "Our terms stay as they are",
  blocks: [
    { title: "Nothing changes." },
    {
      text: `We wrote to you about new terms from ${w.monthDay(d.startsOn)}. We took them back, so everything stays as it is.`,
    },
  ],
  why: "You get this because you have an account.",
});
