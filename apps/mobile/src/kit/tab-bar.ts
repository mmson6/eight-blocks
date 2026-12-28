import type { IconName } from "./icon";

export interface TabInfo {
  readonly name: "index" | "shop" | "orders" | "shelf" | "search";
  readonly title: string;
  readonly icon: IconName;
}
/** Search stands apart from the others on an iPhone. On Android it is a sign at the top of the shop. */
export const TABS: readonly TabInfo[] = [
  { name: "index", title: "Today", icon: "today" },
  { name: "shop", title: "Shop", icon: "shop" },
  { name: "orders", title: "Orders", icon: "orders" },
  { name: "shelf", title: "Shelf", icon: "shelf" },
  { name: "search", title: "Search", icon: "search" },
];
