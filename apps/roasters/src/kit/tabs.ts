import type { TeamCan } from "@eightblocks/contracts";
import type { IconName } from "@eightblocks/phone/kit/icon";

export interface TabInfo {
  /** The name of its file in app/(tabs). */
  readonly name: "index" | "orders" | "roast" | "coffees" | "numbers";
  readonly title: string;
  readonly icon: IconName;
}
export const TABS: readonly TabInfo[] = [
  { name: "index", title: "Today", icon: "today" },
  { name: "orders", title: "Orders", icon: "orders" },
  { name: "roast", title: "Roast", icon: "flame" },
  { name: "coffees", title: "Coffees", icon: "bean" },
  { name: "numbers", title: "Numbers", icon: "chart" },
];
/** Staff sees no amounts, and whoever does the taxes sees nothing else. */
export const tabsOf = (can: TeamCan): readonly TabInfo[] =>
  TABS.filter((t) => (t.name === "numbers" ? can.numbers : can.staff));
export const addressOf = (name: TabInfo["name"]): string => (name === "index" ? "/" : `/${name}`);
