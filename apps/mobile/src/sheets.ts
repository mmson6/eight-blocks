import { makePages, type SheetInfo } from "@eightblocks/phone/kit/pages";
import { TABS } from "./kit/tab-bar";

/** Every page that lies over another one as a sheet. */
export const sheets: readonly SheetInfo[] = [
  { name: "options" },
  { name: "bag", tall: true },
  { name: "bag-line" },
  { name: "bag-how" },
  { name: "ship-to" },
  { name: "address-doubt" },
  { name: "missed" },
  { name: "calendar" },
  { name: "correct-email" },
  { name: "area", tall: true },
  { name: "directions" },
  { name: "hear" },
  { name: "signin-known" },
  { name: "friend" },
  { name: "counter-name" },
  { name: "ask-friend" },
  { name: "cancel" },
  { name: "too-late" },
  { name: "buy-again", tall: true },
  { name: "finished" },
  { name: "scanned" },
  { name: "start-regular", tall: true },
  { name: "regular-change", tall: true },
  { name: "regular-pause" },
  { name: "regular-card" },
];

export const pages = makePages({ tabs: TABS, sheets });
