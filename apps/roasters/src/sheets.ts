import { makePages, type SheetInfo } from "@eightblocks/phone/kit/pages";
import { TABS } from "./kit/tabs";
import { paths } from "./paths";

/** Every page that lies over another one: a sheet on a phone, a window in the middle of a tablet. */
export const sheets: readonly SheetInfo[] = [
  { name: "other-hours", tall: true },
  { name: "wrong-bag" },
  { name: "cannot-make", tall: true },
  { name: "all-roasted" },
  { name: "cannot-roast", tall: true },
  { name: "lost", tall: "phone" },
  { name: "amounts", tall: true },
  { name: "stickers", tall: "phone" },
  { name: "move-roast", tall: true },
  { name: "stop-batch", tall: true },
  { name: "sold-out" },
  { name: "ready-bags" },
  { name: "arrived", tall: true },
  { name: "thing" },
  { name: "disagree", tall: true },
  { name: "add-problem", tall: true },
  { name: "hours", tall: true },
  { name: "invite", tall: true },
  { name: "its-me" },
  { name: "write-to-us", tall: true },
];

export const pages = makePages({
  tabs: TABS,
  sheets,
  trouble: {
    says: {
      no_signal: [
        "This needs a signal.",
        "Handing over, roasting and packing work without one. What you tap is sent later.",
      ],
      down: [
        "It is us, not you.",
        "We are down for a moment, and nothing is lost. Hand over as always: this device keeps it.",
      ],
      gone: ["This is not here anymore.", "Somebody has changed it, or it belongs to another shop."],
      sign_in: ["Sign in to see this.", "Then your shop is there again."],
    },
    goes: { name: "Go to Today", to: paths.today },
    signIn: paths.start,
    once: "Then your shop is here, and from then on it opens without one, too.",
  },
});

/** The same for whoever does the taxes. They hand nothing over, and have no Today. */
export const pagesForBooks: typeof pages = {
  ...pages,
  trouble: {
    says: {
      ...pages.trouble?.says,
      no_signal: ["This needs a signal.", "What you have seen before opens without one."],
      down: ["It is us, not you.", "We are down for a moment, and nothing is lost. Please try again soon."],
    },
    goes: { name: "Go to Numbers", to: paths.numbers },
    signIn: paths.start,
    once: "Then the numbers are here, and what you have seen before opens without one, too.",
  },
};
