import { makePages, type SheetInfo } from "@eightblocks/phone/kit/pages";
import { TABS } from "./kit/tabs";

/** Every page that lies over another one: a sheet on a phone, a window in the middle of a tablet. */
export const sheets: readonly SheetInfo[] = [
  { name: "other-hours", tall: true },
  { name: "wrong-bag" },
  { name: "cannot-make", tall: true },
  { name: "all-roasted" },
  { name: "cannot-roast", tall: true },
  { name: "lost", tall: true },
  { name: "amounts", tall: true },
  { name: "stickers", tall: true },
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
];

export const pages = makePages({ tabs: TABS, sheets });
