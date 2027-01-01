import type { Order, ShelfBag } from "@eightblocks/contracts";
import { placeOf } from "@eightblocks/core/live";
import { byOs } from "@eightblocks/phone/look/os";
import * as w from "@eightblocks/words";
import * as QuickActions from "expo-quick-actions";
import { opens } from "./opens";

/** What comes up when somebody keeps a finger on our icon (App 9.10). Four lines at most, and a line about nothing is not there. */
export async function iconMenu(orders: readonly Order[], bags: readonly ShelfBag[]): Promise<void> {
  const pickup =
    orders.find((o) => placeOf(o.state).is === "ready") ?? orders.find((o) => o.get === "pickup");
  const again = bags.find((b) => b.page && b.coffee && b.cups > 0) ?? bags.find((b) => b.page && b.coffee);
  await QuickActions.setItems([
    ...(again?.page
      ? [
          {
            id: "again",
            title: `Buy ${w.shortCoffee(again.name)} again`,
            icon: byOs("symbol:repeat", "menu_again"),
            params: { page: opens(`/shelf/again/${again.page.shop}/${again.page.coffee}`) },
          },
        ]
      : []),
    ...(pickup
      ? [
          {
            id: "pickup",
            title: "My pickup",
            subtitle: w.shortShop(pickup.shop.name),
            icon: byOs("symbol:qrcode", "menu_pickup"),
            params: { page: opens(`/orders/${pickup.number}`) },
          },
        ]
      : []),
    {
      id: "scan",
      title: "Scan a bag",
      icon: byOs("symbol:camera", "menu_scan"),
      params: { page: opens("/scan") },
    },
    {
      id: "search",
      title: "Search",
      icon: byOs("symbol:magnifyingglass", "menu_search"),
      params: { page: opens("/search") },
    },
  ]);
}
