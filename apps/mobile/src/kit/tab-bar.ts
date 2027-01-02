import type { IconName } from "@eightblocks/phone/kit/icon";
import { isIphone } from "@eightblocks/phone/look/os";

export interface TabInfo {
  readonly name: "index" | "shop" | "orders" | "shelf" | "search";
  readonly title: string;
  readonly icon: IconName;
}
/**
 * Search stands apart from the others on an iPhone. On Android it is a sign at the top of the shop, and opens as a page of its own
 * (app/find.tsx): the tabs of the phone lead nowhere but to a tab that is in the bar.
 */
export const TABS: readonly TabInfo[] = [
  { name: "index", title: "Today", icon: "today" },
  { name: "shop", title: "Shop", icon: "shop" },
  { name: "orders", title: "Orders", icon: "orders" },
  { name: "shelf", title: "Shelf", icon: "shelf" },
  ...(isIphone ? [{ name: "search", title: "Search", icon: "search" } as const] : []),
];
